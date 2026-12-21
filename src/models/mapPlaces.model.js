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

export async function ensureMapPlacesTables() {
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
}

export async function seedMapPlaces() {
  await ensureMapPlacesTables()
  for (const cat of MAP_CATEGORY_SEED) {
    await pool.query(
      `INSERT INTO map_categories (slug, name, icon, color, sort_order)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), color = VALUES(color), sort_order = VALUES(sort_order)`,
      [cat.slug, cat.name, cat.icon, cat.color, cat.sortOrder],
    )
  }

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
        (slug, name, category_slug, description, address, lat, lng, hours_json, internal_path, is_visible, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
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
    hours: parseJson(row.hours_json, null),
    imageUrl: row.image_url || null,
    internalPath: row.internal_path || '',
    isVisible: Boolean(Number(row.is_visible)),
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

export async function createMapPlace(data) {
  const [result] = await pool.query(
    `INSERT INTO map_places
      (slug, name, category_slug, description, address, lat, lng, phone, whatsapp, hours_json, image_url, internal_path, is_visible, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.slug,
      data.name,
      data.categorySlug,
      data.description || '',
      data.address || '',
      data.lat,
      data.lng,
      data.phone || null,
      data.whatsapp || null,
      data.hours ? JSON.stringify(data.hours) : null,
      data.imageUrl || null,
      data.internalPath || null,
      data.isVisible ? 1 : 0,
      data.sortOrder || 0,
    ],
  )
  return findMapPlaceById(result.insertId)
}

export async function updateMapPlace(id, data) {
  const fields = []
  const values = []
  const map = {
    slug: 'slug',
    name: 'name',
    categorySlug: 'category_slug',
    description: 'description',
    address: 'address',
    lat: 'lat',
    lng: 'lng',
    phone: 'phone',
    whatsapp: 'whatsapp',
    imageUrl: 'image_url',
    internalPath: 'internal_path',
    isVisible: 'is_visible',
    sortOrder: 'sort_order',
  }
  for (const [key, col] of Object.entries(map)) {
    if (data[key] === undefined) continue
    fields.push(`${col} = ?`)
    values.push(key === 'isVisible' ? (data[key] ? 1 : 0) : data[key] ?? null)
  }
  if (data.hours !== undefined) {
    fields.push('hours_json = ?')
    values.push(data.hours ? JSON.stringify(data.hours) : null)
  }
  if (!fields.length) return findMapPlaceById(id)
  values.push(id)
  await pool.query(`UPDATE map_places SET ${fields.join(', ')} WHERE id = ?`, values)
  return findMapPlaceById(id)
}

export async function deleteMapPlace(id) {
  const [result] = await pool.query(`DELETE FROM map_places WHERE id = ?`, [id])
  return result.affectedRows > 0
}

export async function updateMapCategory(id, data) {
  const fields = []
  const values = []
  if (data.name !== undefined) {
    fields.push('name = ?')
    values.push(data.name)
  }
  if (data.icon !== undefined) {
    fields.push('icon = ?')
    values.push(data.icon)
  }
  if (data.color !== undefined) {
    fields.push('color = ?')
    values.push(data.color)
  }
  if (data.sortOrder !== undefined) {
    fields.push('sort_order = ?')
    values.push(data.sortOrder)
  }
  if (!fields.length) return null
  values.push(id)
  await pool.query(`UPDATE map_categories SET ${fields.join(', ')} WHERE id = ?`, values)
  const [rows] = await pool.query(`SELECT * FROM map_categories WHERE id = ?`, [id])
  return rows[0] ? mapCategory(rows[0]) : null
}

export async function searchMapPlaces(raw) {
  const like = `%${raw}%`
  const [rows] = await pool.query(
    `SELECT slug, name, address, category_slug
     FROM map_places
     WHERE is_visible = 1 AND (name LIKE ? OR address LIKE ? OR description LIKE ?)
     ORDER BY sort_order ASC
     LIMIT 8`,
    [like, like, like],
  )
  return rows
}
