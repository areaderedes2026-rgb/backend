import { pool } from '../config/db.js'
import { inTransaction } from '../utils/transaction.js'

/** Un cero guardado de antes es "sin cargar", no una coordenada. */
const coordinate = (value) => Number(value) || null

/** Punto marcado a mano o, si falta, el que trae el enlace de Google Maps que se cargó. */
function spotFrom(row, extra) {
  const [lat, lng] = [coordinate(row.lat ?? extra.lat), coordinate(row.lng ?? extra.lng)]
  if (lat && lng) return { lat, lng }
  const link = String(row.map_external_url || '').match(/(?:[?&](?:query|viewpoint|q|ll)=|@)(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i)
  return link ? { lat: Number(link[1]), lng: Number(link[2]) } : { lat: null, lng: null }
}

function parseJsonSafe(value, fallback) {
  if (value == null) return fallback
  if (typeof value === 'object') return value
  if (typeof value !== 'string') return fallback
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

export async function ensureTourismPlaceExtras() {
  const alters = [
    'ALTER TABLE tourism_places ADD COLUMN extra_json TEXT NULL',
    'ALTER TABLE tourism_places ADD COLUMN is_featured TINYINT(1) NOT NULL DEFAULT 0',
    'ALTER TABLE tourism_places ADD COLUMN lat DECIMAL(10,7) NULL',
    'ALTER TABLE tourism_places ADD COLUMN lng DECIMAL(10,7) NULL',
    'ALTER TABLE tourism_places ADD COLUMN map_place_slug VARCHAR(160) NULL',
  ]
  for (const sql of alters) {
    try {
      await pool.query(sql)
    } catch {
      /* already exists */
    }
  }
}

function extraFrom(row) {
  return parseJsonSafe(row.extra_json, {})
}

function mapRow(row) {
  if (!row) return null
  const extra = extraFrom(row)
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category || '',
    shortDescription: row.short_description || '',
    fullDescription: row.full_description || '',
    imageUrl: row.image_url || '',
    gallery: parseJsonSafe(row.gallery_json, []),
    address: row.address || '',
    howToGet: row.how_to_get || '',
    mapEmbedUrl: row.map_embed_url || '',
    mapExternalUrl: row.map_external_url || '',
    contactPhone: row.contact_phone || '',
    contactEmail: row.contact_email || '',
    contactWhatsapp: row.contact_whatsapp || '',
    visitingHours: row.visiting_hours || '',
    sortOrder: Number(row.sort_order) || 0,
    isActive: Boolean(row.is_active),
    featured: Boolean(Number(row.is_featured)) || Boolean(extra.featured),
    ...spotFrom(row, extra),
    mapPlaceSlug: row.map_place_slug || extra.mapPlaceSlug || '',
    cost: extra.cost || '',
    accessibility: extra.accessibility || '',
    tips: extra.tips || '',
    updatedAt: row.updated_at,
  }
}

export async function listTourismPlaces({ onlyActive = false } = {}) {
  const where = onlyActive ? 'WHERE is_active = 1' : ''
  const [rows] = await pool.query(
    `SELECT * FROM tourism_places
     ${where}
     ORDER BY sort_order ASC, name ASC`,
  )
  return rows.map(mapRow)
}

export async function findTourismPlaceBySlug(slug, { includeInactive = false } = {}) {
  const [rows] = await pool.query(
    `SELECT * FROM tourism_places
     WHERE slug = ?
     ${includeInactive ? '' : 'AND is_active = 1'}
     LIMIT 1`,
    [slug],
  )
  return mapRow(rows[0] ?? null)
}

export async function findTourismPlaceById(id) {
  const [rows] = await pool.query('SELECT * FROM tourism_places WHERE id = ? LIMIT 1', [id])
  return mapRow(rows[0] ?? null)
}

export async function findTourismPlaceByName(name) {
  const [rows] = await pool.query(
    'SELECT * FROM tourism_places WHERE LOWER(name) = LOWER(?) LIMIT 1',
    [name],
  )
  return mapRow(rows[0] ?? null)
}

export async function findTourismPlaceBySlugAny(slug) {
  const [rows] = await pool.query('SELECT * FROM tourism_places WHERE slug = ? LIMIT 1', [slug])
  return mapRow(rows[0] ?? null)
}

function extraPayload(payload) {
  return JSON.stringify({
    cost: payload.cost || '',
    accessibility: payload.accessibility || '',
    tips: payload.tips || '',
    featured: Boolean(payload.featured),
    lat: payload.lat ?? null,
    lng: payload.lng ?? null,
    mapPlaceSlug: payload.mapPlaceSlug || '',
  })
}

export async function createTourismPlaceRow(payload) {
  const [result] = await pool.query(
    `INSERT INTO tourism_places (
      slug,
      name,
      category,
      short_description,
      full_description,
      image_url,
      gallery_json,
      address,
      how_to_get,
      map_embed_url,
      map_external_url,
      contact_phone,
      contact_email,
      contact_whatsapp,
      visiting_hours,
      sort_order,
      is_active,
      extra_json,
      is_featured,
      lat,
      lng,
      map_place_slug
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.slug,
      payload.name,
      payload.category,
      payload.shortDescription,
      payload.fullDescription,
      payload.imageUrl,
      JSON.stringify(payload.gallery),
      payload.address,
      payload.howToGet,
      payload.mapEmbedUrl,
      payload.mapExternalUrl,
      payload.contactPhone,
      payload.contactEmail,
      payload.contactWhatsapp,
      payload.visitingHours,
      payload.sortOrder,
      payload.isActive ? 1 : 0,
      extraPayload(payload),
      payload.featured ? 1 : 0,
      payload.lat ?? null,
      payload.lng ?? null,
      payload.mapPlaceSlug || null,
    ],
  )
  return findTourismPlaceById(result.insertId)
}

export async function updateTourismPlaceRow(id, payload) {
  await pool.query(
    `UPDATE tourism_places
     SET slug = ?,
         name = ?,
         category = ?,
         short_description = ?,
         full_description = ?,
         image_url = ?,
         gallery_json = ?,
         address = ?,
         how_to_get = ?,
         map_embed_url = ?,
         map_external_url = ?,
         contact_phone = ?,
         contact_email = ?,
         contact_whatsapp = ?,
         visiting_hours = ?,
         sort_order = ?,
         is_active = ?,
         extra_json = ?,
         is_featured = ?,
         lat = ?,
         lng = ?,
         map_place_slug = ?
     WHERE id = ?`,
    [
      payload.slug,
      payload.name,
      payload.category,
      payload.shortDescription,
      payload.fullDescription,
      payload.imageUrl,
      JSON.stringify(payload.gallery),
      payload.address,
      payload.howToGet,
      payload.mapEmbedUrl,
      payload.mapExternalUrl,
      payload.contactPhone,
      payload.contactEmail,
      payload.contactWhatsapp,
      payload.visitingHours,
      payload.sortOrder,
      payload.isActive ? 1 : 0,
      extraPayload(payload),
      payload.featured ? 1 : 0,
      payload.lat ?? null,
      payload.lng ?? null,
      payload.mapPlaceSlug || null,
      id,
    ],
  )
  return findTourismPlaceById(id)
}

export async function deleteTourismPlaceRow(id) {
  const [result] = await pool.query('DELETE FROM tourism_places WHERE id = ? LIMIT 1', [id])
  return result.affectedRows > 0
}

export async function setTourismPlaceActive(id, isActive) {
  await pool.query('UPDATE tourism_places SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id])
  return findTourismPlaceById(id)
}

export function sortTourismPlaces(ids) {
  return inTransaction(async (conn) => {
    for (const [i, id] of ids.entries()) {
      await conn.query('UPDATE tourism_places SET sort_order = ? WHERE id = ?', [i + 1, id])
    }
  })
}

export async function nextTourismSortOrder() {
  const [[row]] = await pool.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM tourism_places')
  return Number(row.next)
}
