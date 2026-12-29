import { pool } from '../config/db.js'
import { MAP_CATEGORY_SEED, MAP_PLACE_SEED, guessPlaceCategory } from '../data/mapPlacesSeed.js'
import { slugify } from '../utils/slugify.js'

function parseJson(value, fallback) {
  if (value == null) return fallback
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

let ready = null

/** Crea o completa las tablas una sola vez por arranque. */
export function ensureMapPlacesTables() {
  ready ??= prepareTables().catch((error) => {
    ready = null
    throw error
  })
  return ready
}

async function prepareTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS map_categories (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(80) NOT NULL UNIQUE,
      name VARCHAR(80) NOT NULL,
      icon VARCHAR(40) NOT NULL DEFAULT 'home',
      color VARCHAR(16) NOT NULL DEFAULT '#0B1220',
      sort_order INT NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS map_places (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(160) NOT NULL UNIQUE,
      name VARCHAR(180) NOT NULL,
      category_slug VARCHAR(80) NOT NULL,
      description VARCHAR(400) NULL,
      address VARCHAR(220) NULL,
      lat DECIMAL(10,7) NOT NULL,
      lng DECIMAL(10,7) NOT NULL,
      phone VARCHAR(40) NULL,
      whatsapp VARCHAR(40) NULL,
      hours_json TEXT NULL,
      image_url VARCHAR(2048) NULL,
      internal_path VARCHAR(220) NULL,
      is_visible TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    )
  `)
  const [columns] = await pool.query(`SHOW COLUMNS FROM map_places LIKE 'needs_review'`)
  if (!columns.length) {
    await pool.query(`ALTER TABLE map_places ADD COLUMN needs_review TINYINT(1) NOT NULL DEFAULT 0 AFTER is_visible`)
    await markSeededPlaces()
  }
}

/** Los lugares de fábrica se ubicaron a ojo y con horarios supuestos: quedan «por revisar». */
async function markSeededPlaces() {
  const [rows] = await pool.query(`SELECT id, slug, lat, lng FROM map_places`)
  const seeds = new Map(MAP_PLACE_SEED.map((place) => [place.slug, place]))
  const ids = rows
    .filter((row) => {
      const seed = seeds.get(row.slug)
      return seed && Number(row.lat) === seed.lat && Number(row.lng) === seed.lng
    })
    .map((row) => row.id)
  if (ids.length) await pool.query(`UPDATE map_places SET needs_review = 1, updated_at = updated_at WHERE id IN (?)`, [ids])
}

/** Solo con las tablas vacías: si no, en cada arranque volvería lo que se borró o se cambió en el panel. */
export async function seedMapPlaces() {
  await ensureMapPlacesTables()
  const [[{ places, categories }]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM map_places) AS places, (SELECT COUNT(*) FROM map_categories) AS categories`,
  )
  if (!categories) await seedCategories()
  if (!places) await seedPlaces()
}

async function seedCategories() {
  for (const cat of MAP_CATEGORY_SEED) {
    await pool.query(
      `INSERT INTO map_categories (slug, name, icon, color, sort_order)
       VALUES (?, ?, ?, ?, ?)`,
      [cat.slug, cat.name, cat.icon, cat.color, cat.sortOrder],
    )
  }
}

async function seedPlaces() {
  try {
    const [mapRows] = await pool.query(`SELECT points_json FROM home_map_content WHERE id = 1 LIMIT 1`)
    const points = parseJson(mapRows[0]?.points_json, [])
    if (Array.isArray(points)) {
      for (const point of points) {
        const name = String(point.title || '').trim()
        if (!name) continue
        const slug = slugify(point.id || name)
        const [found] = await pool.query(`SELECT id FROM map_places WHERE slug = ? LIMIT 1`, [slug])
        if (found.length) continue
        await pool.query(
          `INSERT INTO map_places
            (slug, name, category_slug, description, address, lat, lng, is_visible, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            slug,
            name,
            guessPlaceCategory(name, point.subtitle),
            point.subtitle || '',
            point.address || '',
            Number(point.lat),
            Number(point.lng),
            point.isActive === false ? 0 : 1,
            Number(point.sortOrder) || 0,
          ],
        )
      }
    }
  } catch {
    /* home_map_content puede no existir */
  }

  for (const place of MAP_PLACE_SEED) {
    const [found] = await pool.query(`SELECT id FROM map_places WHERE slug = ? LIMIT 1`, [place.slug])
    if (found.length) continue
    await pool.query(
      `INSERT INTO map_places
        (slug, name, category_slug, description, address, lat, lng, hours_json, internal_path, is_visible, needs_review, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      [
        place.slug,
        place.name,
        place.category,
        place.description || '',
        place.address || '',
        place.lat,
        place.lng,
        place.hours || null,
        place.internalPath || null,
        place.sortOrder || 0,
      ],
    )
  }
}

/** Lista de turnos. Lo guardado antes era un solo turno suelto. */
function readHours(value) {
  const hours = parseJson(value, null)
  if (!hours) return []
  return (Array.isArray(hours) ? hours : [hours]).filter((slot) => slot?.open && slot?.close)
}

export function mapCategory(row) {
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    icon: row.icon,
    color: row.color,
    sortOrder: Number(row.sort_order) || 0,
    isActive: Boolean(Number(row.is_active)),
  }
}

export function mapPlace(row) {
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    categorySlug: row.category_slug,
    description: row.description || '',
    address: row.address || '',
    lat: Number(row.lat),
    lng: Number(row.lng),
    phone: row.phone || '',
    whatsapp: row.whatsapp || '',
    hours: readHours(row.hours_json),
    imageUrl: row.image_url || null,
    internalPath: row.internal_path || '',
    isVisible: Boolean(Number(row.is_visible)),
    needsReview: Boolean(Number(row.needs_review)),
    sortOrder: Number(row.sort_order) || 0,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  }
}

export async function listMapCategories() {
  await ensureMapPlacesTables()
  const [rows] = await pool.query(`SELECT * FROM map_categories ORDER BY sort_order ASC`)
  return rows.map(mapCategory)
}

export async function listMapPlaces({ includeHidden = false } = {}) {
  await ensureMapPlacesTables()
  const sql = includeHidden
    ? `SELECT * FROM map_places ORDER BY sort_order ASC, name ASC`
    : `SELECT * FROM map_places WHERE is_visible = 1 ORDER BY sort_order ASC, name ASC`
  const [rows] = await pool.query(sql)
  return rows.map(mapPlace)
}

export async function findMapPlaceById(id) {
  const [rows] = await pool.query(`SELECT * FROM map_places WHERE id = ? LIMIT 1`, [id])
  return rows[0] ? mapPlace(rows[0]) : null
}

export async function findMapPlaceBySlug(slug) {
  const [rows] = await pool.query(`SELECT * FROM map_places WHERE slug = ? AND is_visible = 1 LIMIT 1`, [slug])
  return rows[0] ? mapPlace(rows[0]) : null
}

const COLUMNS = {
  name: 'name',
  categorySlug: 'category_slug',
  description: 'description',
  address: 'address',
  lat: 'lat',
  lng: 'lng',
  phone: 'phone',
  whatsapp: 'whatsapp',
  hours: 'hours_json',
  imageUrl: 'image_url',
  internalPath: 'internal_path',
  isVisible: 'is_visible',
}

/** Pares columna/valor de un lugar ya validado por el servicio. */
function columnValues(data) {
  return Object.entries(COLUMNS).map(([key, column]) => {
    const value = data[key]
    if (key === 'hours') return [column, value.length ? JSON.stringify(value) : null]
    if (key === 'isVisible') return [column, value ? 1 : 0]
    return [column, value === '' ? null : value]
  })
}

export async function isPlaceSlugTaken(slug) {
  const [rows] = await pool.query(`SELECT id FROM map_places WHERE slug = ? LIMIT 1`, [slug])
  return rows.length > 0
}

export async function createMapPlace(slug, data) {
  const pairs = [['slug', slug], ...columnValues(data)]
  const [result] = await pool.query(
    `INSERT INTO map_places (${pairs.map(([column]) => column).join(', ')}) VALUES (${pairs.map(() => '?').join(', ')})`,
    pairs.map(([, value]) => value),
  )
  return findMapPlaceById(result.insertId)
}

/** Guardar un lugar desde el panel lo da por revisado. La dirección (slug) no cambia: la usan eventos y enlaces. */
export async function updateMapPlace(id, data) {
  const pairs = [...columnValues(data), ['needs_review', 0]]
  await pool.query(`UPDATE map_places SET ${pairs.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`, [
    ...pairs.map(([, value]) => value),
    id,
  ])
  return findMapPlaceById(id)
}

export async function setMapPlaceVisible(id, visible) {
  await pool.query(`UPDATE map_places SET is_visible = ? WHERE id = ?`, [visible ? 1 : 0, id])
  return findMapPlaceById(id)
}

/** Cuántos eventos señalan cada lugar. */
export async function countEventsByPlace() {
  const [rows] = await pool.query(
    `SELECT map_place_slug AS slug, COUNT(*) AS total FROM events WHERE map_place_slug IS NOT NULL AND map_place_slug <> '' GROUP BY map_place_slug`,
  )
  return Object.fromEntries(rows.map((row) => [row.slug, Number(row.total)]))
}

export async function deleteMapPlace(id) {
  const [result] = await pool.query(`DELETE FROM map_places WHERE id = ?`, [id])
  return result.affectedRows > 0
}

export async function createMapCategory(slug, data) {
  await pool.query(
    `INSERT INTO map_categories (slug, name, icon, color, is_active, sort_order)
     SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 10 FROM map_categories`,
    [slug, data.name, data.icon, data.color, data.isActive ? 1 : 0],
  )
}

export async function updateMapCategory(id, data) {
  await pool.query(`UPDATE map_categories SET name = ?, icon = ?, color = ?, is_active = ? WHERE id = ?`, [
    data.name,
    data.icon,
    data.color,
    data.isActive ? 1 : 0,
    id,
  ])
}

export async function reorderMapCategories(ids) {
  for (const [index, id] of ids.entries()) {
    await pool.query(`UPDATE map_categories SET sort_order = ? WHERE id = ?`, [(index + 1) * 10, id])
  }
}

export async function deleteMapCategory(id) {
  await pool.query(`DELETE FROM map_categories WHERE id = ?`, [id])
}
