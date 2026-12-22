import { pool } from '../config/db.js'

export async function ensureNewsTagsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS news_tags (
      news_id INT NOT NULL,
      category_id INT NOT NULL,
      PRIMARY KEY (news_id, category_id),
      KEY news_tags_category_idx (category_id)
    )
  `)
}

export async function addNewsTag(newsId, categoryId) {
  await pool.query(
    `INSERT IGNORE INTO news_tags (news_id, category_id) VALUES (?, ?)`,
    [newsId, categoryId],
  )
}

/** Deja exactamente estas etiquetas; los identificadores inexistentes se ignoran. */
export async function replaceNewsTags(newsId, categoryIds) {
  await ensureNewsTagsTable()
  await pool.query('DELETE FROM news_tags WHERE news_id = ?', [newsId])
  if (!categoryIds.length) return
  await pool.query(
    `INSERT INTO news_tags (news_id, category_id)
     SELECT ?, c.id FROM categories c WHERE c.id IN (${categoryIds.map(() => '?').join(',')})`,
    [newsId, ...categoryIds],
  )
}

export async function deleteTagLinks(categoryId) {
  await ensureNewsTagsTable()
  await pool.query('DELETE FROM news_tags WHERE category_id = ?', [categoryId])
}

/** Cuántas notas usan cada categoría, como principal o como etiqueta. */
export async function countNewsByCategory() {
  await ensureNewsTagsTable()
  const [rows] = await pool.query(
    `SELECT u.category_id, COUNT(*) AS total FROM (
       SELECT id AS news_id, category_id FROM news WHERE category_id IS NOT NULL
       UNION
       SELECT news_id, category_id FROM news_tags
     ) u GROUP BY u.category_id`,
  )
  return Object.fromEntries(rows.map((r) => [String(r.category_id), Number(r.total)]))
}

export async function findTagsByNewsIds(ids) {
  const list = [...new Set((ids || []).map(Number).filter((n) => n > 0))]
  if (!list.length) return new Map()
  await ensureNewsTagsTable()
  const placeholders = list.map(() => '?').join(',')
  const [rows] = await pool.query(
    `SELECT nt.news_id, c.id, c.name, c.slug
     FROM news_tags nt
     INNER JOIN categories c ON c.id = nt.category_id
     WHERE nt.news_id IN (${placeholders})
     ORDER BY c.name ASC`,
    list,
  )
  const map = new Map()
  for (const row of rows) {
    const key = Number(row.news_id)
    const arr = map.get(key) || []
    arr.push({ id: String(row.id), name: row.name, slug: row.slug })
    map.set(key, arr)
  }
  return map
}
