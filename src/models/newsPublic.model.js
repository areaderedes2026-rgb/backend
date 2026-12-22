import { pool } from '../config/db.js'
import { PUBLIC_VISIBLE_SQL } from './news.model.js'

const CARD_COLUMNS = `n.id, n.slug, n.title, n.summary, n.body, n.published_at, n.image_url,
  n.is_featured, n.cover_caption, n.cover_focal, n.highlight_text,
  c.name AS category_name, c.slug AS category_slug`

/** Día calendario en Argentina (AAAA-MM-DD), sin depender de la zona horaria del servidor. */
export function argentinaDay(date = new Date()) {
  return new Date(date.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

let tablesReady = null

/** Lecturas por día (sin datos personales) y ajustes del módulo. */
export function ensureNewsPublicTables() {
  if (!tablesReady) {
    tablesReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS news_views_daily (
          news_id INT UNSIGNED NOT NULL,
          day DATE NOT NULL,
          views INT UNSIGNED NOT NULL DEFAULT 0,
          PRIMARY KEY (news_id, day),
          KEY news_views_daily_day_idx (day),
          CONSTRAINT news_views_daily_news_fk FOREIGN KEY (news_id) REFERENCES news (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      await pool.query(`
        CREATE TABLE IF NOT EXISTS news_settings (
          id TINYINT NOT NULL PRIMARY KEY,
          content_json LONGTEXT NOT NULL,
          updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    })().catch((err) => {
      tablesReady = null
      throw err
    })
  }
  return tablesReady
}

export async function addDailyView(newsId) {
  await ensureNewsPublicTables()
  await pool.query(
    `INSERT INTO news_views_daily (news_id, day, views) VALUES (?, ?, 1)
     ON DUPLICATE KEY UPDATE views = views + 1`,
    [newsId, argentinaDay()],
  )
}

export async function readNewsSettings() {
  await ensureNewsPublicTables()
  const [rows] = await pool.query('SELECT content_json FROM news_settings WHERE id = 1 LIMIT 1')
  try {
    return JSON.parse(rows[0]?.content_json || '{}') || {}
  } catch {
    return {}
  }
}

export async function writeNewsSettings(settings) {
  await ensureNewsPublicTables()
  await pool.query(
    `INSERT INTO news_settings (id, content_json) VALUES (1, ?)
     ON DUPLICATE KEY UPDATE content_json = VALUES(content_json)`,
    [JSON.stringify(settings)],
  )
}

/** Lecturas por nota desde un día dado y el primer día con registro. */
export async function findViewsSince(day) {
  await ensureNewsPublicTables()
  const [byNews] = await pool.query(
    'SELECT news_id, SUM(views) AS views FROM news_views_daily WHERE day >= ? GROUP BY news_id',
    [day],
  )
  const [[first]] = await pool.query(
    "SELECT DATE_FORMAT(MIN(day), '%Y-%m-%d') AS day FROM news_views_daily",
  )
  return { byNews, firstDay: first.day }
}

function buildWhere({ words = [], categoryId, mainCategoryId, from, to, excludeIds = [] }) {
  const where = [PUBLIC_VISIBLE_SQL]
  const values = []
  for (const word of words) {
    const like = `%${word.replace(/[\\%_]/g, '\\$&')}%`
    where.push(`(n.title LIKE ? OR n.summary LIKE ? OR n.body LIKE ? OR c.name LIKE ? OR EXISTS (
      SELECT 1 FROM news_tags st INNER JOIN categories sc ON sc.id = st.category_id
      WHERE st.news_id = n.id AND sc.name LIKE ?))`)
    values.push(like, like, like, like, like)
  }
  if (categoryId) {
    where.push(`(n.category_id = ? OR EXISTS (
      SELECT 1 FROM news_tags ct WHERE ct.news_id = n.id AND ct.category_id = ?))`)
    values.push(categoryId, categoryId)
  }
  if (mainCategoryId) {
    where.push('n.category_id = ?')
    values.push(mainCategoryId)
  }
  if (from && to) {
    where.push('n.published_at >= ? AND n.published_at < ?')
    values.push(from, to)
  }
  if (excludeIds.length) {
    where.push(`n.id NOT IN (${excludeIds.map(() => '?').join(',')})`)
    values.push(...excludeIds)
  }
  return { sql: where.join(' AND '), values }
}

export async function findFeed({ filters, oldestFirst = false, offset = 0, limit = 9 }) {
  const { sql, values } = buildWhere(filters)
  const dir = oldestFirst ? 'ASC' : 'DESC'
  const [[count], [rows]] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) AS total FROM news n LEFT JOIN categories c ON c.id = n.category_id WHERE ${sql}`,
      values,
    ),
    pool.query(
      `SELECT ${CARD_COLUMNS} FROM news n LEFT JOIN categories c ON c.id = n.category_id
       WHERE ${sql} ORDER BY n.published_at ${dir}, n.id ${dir} LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    ),
  ])
  return { total: Number(count[0].total), rows }
}

/** Las marcadas como destacadas primero; se completa hasta 3 con las más recientes. */
export async function findFeatured(limit = 3) {
  const [rows] = await pool.query(
    `SELECT ${CARD_COLUMNS} FROM news n LEFT JOIN categories c ON c.id = n.category_id
     WHERE ${PUBLIC_VISIBLE_SQL}
     ORDER BY n.is_featured DESC, n.published_at DESC, n.id DESC LIMIT ?`,
    [limit],
  )
  return rows
}

/**
 * Lecturas de los últimos 30 días. Una nota publicada en ese período tiene ahí todas sus lecturas;
 * para las anteriores se suma el registro diario.
 */
export async function findMostRead(limit = 4) {
  await ensureNewsPublicTables()
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const [rows] = await pool.query(
    `SELECT ${CARD_COLUMNS},
       CASE WHEN n.published_at >= ? THEN COALESCE(ns.views_count, 0) ELSE COALESCE(d.views, 0) END AS recent_views
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     LEFT JOIN (
       SELECT news_id, SUM(views) AS views FROM news_views_daily WHERE day >= ? GROUP BY news_id
     ) d ON d.news_id = n.id
     WHERE ${PUBLIC_VISIBLE_SQL}
     HAVING recent_views > 0
     ORDER BY recent_views DESC, n.published_at DESC LIMIT ?`,
    [since, argentinaDay(since), limit],
  )
  return rows
}

export async function findPublishedDates() {
  const [rows] = await pool.query(`SELECT n.published_at FROM news n WHERE ${PUBLIC_VISIBLE_SQL}`)
  return rows.map((row) => row.published_at)
}

/** Categorías y etiquetas con al menos una nota pública. */
export async function findUsedCategories() {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, c.slug, c.kind, c.show_on_home, c.home_order, COUNT(u.news_id) AS total
     FROM categories c
     INNER JOIN (
       SELECT n.category_id, n.id AS news_id FROM news n WHERE ${PUBLIC_VISIBLE_SQL}
       UNION
       SELECT nt.category_id, n.id AS news_id FROM news_tags nt
       INNER JOIN news n ON n.id = nt.news_id WHERE ${PUBLIC_VISIBLE_SQL}
     ) u ON u.category_id = c.id
     GROUP BY c.id, c.name, c.slug, c.kind, c.show_on_home, c.home_order
     ORDER BY (c.kind = 'principal') DESC, c.home_order ASC, c.name ASC`,
  )
  return rows
}

export async function findLatestWithPhoto(categoryId) {
  const [rows] = await pool.query(
    `SELECT ${CARD_COLUMNS} FROM news n LEFT JOIN categories c ON c.id = n.category_id
     WHERE ${PUBLIC_VISIBLE_SQL} AND n.image_url IS NOT NULL AND n.image_url <> ''
       AND (n.category_id = ? OR EXISTS (
         SELECT 1 FROM news_tags lt WHERE lt.news_id = n.id AND lt.category_id = ?))
     ORDER BY n.published_at DESC, n.id DESC LIMIT 1`,
    [categoryId, categoryId],
  )
  return rows[0] ?? null
}

/** Nota pública inmediatamente anterior o siguiente por fecha. */
export async function findNeighbor(row, newer) {
  const op = newer ? '>' : '<'
  const dir = newer ? 'ASC' : 'DESC'
  const [rows] = await pool.query(
    `SELECT ${CARD_COLUMNS} FROM news n LEFT JOIN categories c ON c.id = n.category_id
     WHERE ${PUBLIC_VISIBLE_SQL}
       AND (n.published_at ${op} ? OR (n.published_at = ? AND n.id ${op} ?))
     ORDER BY n.published_at ${dir}, n.id ${dir} LIMIT 1`,
    [row.published_at, row.published_at, row.id],
  )
  return rows[0] ?? null
}

export async function findPublicByIds(ids) {
  if (!ids.length) return []
  const [rows] = await pool.query(
    `SELECT ${CARD_COLUMNS} FROM news n LEFT JOIN categories c ON c.id = n.category_id
     WHERE ${PUBLIC_VISIBLE_SQL} AND n.id IN (${ids.map(() => '?').join(',')})`,
    ids,
  )
  const byId = new Map(rows.map((row) => [Number(row.id), row]))
  return ids.map((id) => byId.get(id)).filter(Boolean)
}

/** Más etiquetas en común primero; después misma categoría y más recientes. */
export async function findRelated({ newsId, categoryId, excludeIds, limit }) {
  const [rows] = await pool.query(
    `SELECT ${CARD_COLUMNS},
       (SELECT COUNT(*) FROM news_tags a INNER JOIN news_tags b ON b.category_id = a.category_id
        WHERE a.news_id = n.id AND b.news_id = ?) AS shared_tags
     FROM news n LEFT JOIN categories c ON c.id = n.category_id
     WHERE ${PUBLIC_VISIBLE_SQL} AND n.id NOT IN (${excludeIds.map(() => '?').join(',')})
     ORDER BY shared_tags DESC, (n.category_id <=> ?) DESC, n.published_at DESC, n.id DESC LIMIT ?`,
    [newsId, ...excludeIds, categoryId, limit],
  )
  return rows
}
