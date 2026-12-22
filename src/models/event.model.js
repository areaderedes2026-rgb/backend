import { pool } from '../config/db.js'
import { EVENT_CATEGORIES, guessEventCategory } from '../data/eventCategories.js'

async function addColumn(sql) {
  try {
    await pool.query(sql)
  } catch (err) {
    if (err?.code !== 'ER_DUP_FIELDNAME') throw err
  }
}

let schemaReady = null

/** Se revisa una sola vez por arranque; si falla, el próximo pedido lo vuelve a intentar. */
export function ensureEventSchema() {
  schemaReady ||= prepareEventSchema().catch((err) => {
    schemaReady = null
    throw err
  })
  return schemaReady
}

async function prepareEventSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS event_categories (
      slug VARCHAR(80) NOT NULL PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      color VARCHAR(16) NOT NULL DEFAULT '#2F8FE0',
      icon VARCHAR(40) NOT NULL DEFAULT 'star',
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1
    )
  `)
  for (const cat of EVENT_CATEGORIES) {
    await pool.query(
      `INSERT IGNORE INTO event_categories (slug, name, color, icon, sort_order)
       VALUES (?, ?, ?, ?, ?)`,
      [cat.slug, cat.name, cat.color, cat.icon, cat.sortOrder],
    )
  }

  await addColumn(`ALTER TABLE events ADD COLUMN ends_at DATETIME NULL`)
  await addColumn(`ALTER TABLE events ADD COLUMN has_time TINYINT(1) NOT NULL DEFAULT 1`)
  await addColumn(`ALTER TABLE events ADD COLUMN category_slug VARCHAR(80) NOT NULL DEFAULT 'cultura'`)
  await addColumn(`ALTER TABLE events ADD COLUMN map_place_slug VARCHAR(160) NULL`)
  await addColumn(`ALTER TABLE events ADD COLUMN is_featured TINYINT(1) NOT NULL DEFAULT 0`)
  await addColumn(`ALTER TABLE events ADD COLUMN ticket_type VARCHAR(20) NOT NULL DEFAULT 'free'`)
  await addColumn(`ALTER TABLE events ADD COLUMN ticket_url VARCHAR(2048) NULL`)
  await addColumn(`ALTER TABLE events ADD COLUMN external_url VARCHAR(2048) NULL`)

  const [rows] = await pool.query(
    `SELECT id, title, place, category_slug FROM events WHERE category_slug IS NULL OR category_slug = ''`,
  )
  for (const row of rows) {
    const guessed = guessEventCategory(row.title, row.place)
    if (guessed && guessed !== row.category_slug) {
      await pool.query(`UPDATE events SET category_slug = ? WHERE id = ?`, [guessed, row.id])
    }
  }
}

function mapEventRow(row) {
  if (!row) return null
  const hasTime = row.has_time == null ? true : Boolean(Number(row.has_time))
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    eventDate: row.event_date,
    endsAt: row.ends_at || null,
    hasTime,
    place: row.place,
    summary: row.summary,
    flyerUrl: row.flyer_url,
    categorySlug: row.category_slug || 'cultura',
    categoryName: row.category_name || null,
    categoryColor: row.category_color || null,
    categoryIcon: row.category_icon || null,
    mapPlaceSlug: row.map_place_slug || '',
    lat: row.place_lat != null ? Number(row.place_lat) : null,
    lng: row.place_lng != null ? Number(row.place_lng) : null,
    mapPlaceName: row.map_place_name || '',
    isFeatured: Boolean(Number(row.is_featured)),
    ticketType: row.ticket_type === 'paid' ? 'paid' : 'free',
    ticketUrl: row.ticket_url || '',
    externalUrl: row.external_url || '',
    isActive: Boolean(row.is_active),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Las tablas pudieron crearse con cotejamientos distintos; sin igualarlos, MySQL rechaza el JOIN.
const SELECT_EVENT = `
  SELECT
    e.id, e.slug, e.title, e.event_date, e.ends_at, e.has_time, e.place, e.summary, e.flyer_url,
    e.category_slug, e.map_place_slug, e.is_featured, e.ticket_type, e.ticket_url, e.external_url,
    e.is_active, e.sort_order, e.created_at, e.updated_at,
    c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
    mp.lat AS place_lat, mp.lng AS place_lng, mp.name AS map_place_name
  FROM events e
  LEFT JOIN event_categories c ON c.slug = CONVERT(e.category_slug USING utf8mb4) COLLATE utf8mb4_unicode_ci
  LEFT JOIN map_places mp ON mp.slug = CONVERT(e.map_place_slug USING utf8mb4) COLLATE utf8mb4_unicode_ci
`

export async function listEventCategories() {
  await ensureEventSchema()
  const [rows] = await pool.query(
    `SELECT slug, name, color, icon, sort_order, is_active FROM event_categories ORDER BY sort_order ASC`,
  )
  return rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    color: row.color,
    icon: row.icon,
    sortOrder: Number(row.sort_order) || 0,
    isActive: Boolean(Number(row.is_active)),
  }))
}

export async function upsertEventCategory(payload) {
  await ensureEventSchema()
  const slug = String(payload.slug || '').trim()
  if (!slug) return null
  await pool.query(
    `INSERT INTO event_categories (slug, name, color, icon, sort_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), color = VALUES(color), icon = VALUES(icon),
       sort_order = VALUES(sort_order), is_active = VALUES(is_active)`,
    [
      slug,
      payload.name || slug,
      payload.color || '#2F8FE0',
      payload.icon || 'star',
      Number(payload.sortOrder) || 0,
      payload.isActive === false ? 0 : 1,
    ],
  )
  const cats = await listEventCategories()
  return cats.find((c) => c.slug === slug) || null
}

export async function listEventsRows({ onlyActive = false } = {}) {
  await ensureEventSchema()
  const where = onlyActive ? 'WHERE e.is_active = 1' : ''
  const [rows] = await pool.query(
    `${SELECT_EVENT} ${where} ORDER BY e.event_date ASC, e.sort_order ASC, e.id ASC`,
  )
  return rows.map(mapEventRow)
}

export async function findEventByIdRow(id) {
  await ensureEventSchema()
  const [rows] = await pool.query(`${SELECT_EVENT} WHERE e.id = ? LIMIT 1`, [id])
  return mapEventRow(rows[0] ?? null)
}

export async function findEventBySlugRow(slug) {
  await ensureEventSchema()
  const [rows] = await pool.query(`${SELECT_EVENT} WHERE e.slug = ? LIMIT 1`, [slug])
  return mapEventRow(rows[0] ?? null)
}

export async function createEventRow(payload) {
  await ensureEventSchema()
  const [result] = await pool.query(
    `INSERT INTO events
      (slug, title, event_date, ends_at, has_time, place, summary, flyer_url, category_slug,
       map_place_slug, is_featured, ticket_type, ticket_url, external_url, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.slug,
      payload.title,
      payload.eventDate,
      payload.endsAt || null,
      payload.hasTime === false ? 0 : 1,
      payload.place,
      payload.summary,
      payload.flyerUrl,
      payload.categorySlug || 'cultura',
      payload.mapPlaceSlug || null,
      payload.isFeatured ? 1 : 0,
      payload.ticketType === 'paid' ? 'paid' : 'free',
      payload.ticketUrl || null,
      payload.externalUrl || null,
      payload.isActive ? 1 : 0,
      payload.sortOrder,
    ],
  )
  return findEventByIdRow(result.insertId)
}

export async function updateEventRow(id, payload) {
  await ensureEventSchema()
  await pool.query(
    `UPDATE events
     SET slug = ?, title = ?, event_date = ?, ends_at = ?, has_time = ?, place = ?, summary = ?,
         flyer_url = ?, category_slug = ?, map_place_slug = ?, is_featured = ?, ticket_type = ?,
         ticket_url = ?, external_url = ?, is_active = ?, sort_order = ?
     WHERE id = ?`,
    [
      payload.slug,
      payload.title,
      payload.eventDate,
      payload.endsAt || null,
      payload.hasTime === false ? 0 : 1,
      payload.place,
      payload.summary,
      payload.flyerUrl,
      payload.categorySlug || 'cultura',
      payload.mapPlaceSlug || null,
      payload.isFeatured ? 1 : 0,
      payload.ticketType === 'paid' ? 'paid' : 'free',
      payload.ticketUrl || null,
      payload.externalUrl || null,
      payload.isActive ? 1 : 0,
      payload.sortOrder,
      id,
    ],
  )
  return findEventByIdRow(id)
}

export async function deleteEventRow(id) {
  const [result] = await pool.query('DELETE FROM events WHERE id = ?', [id])
  return result.affectedRows > 0
}
