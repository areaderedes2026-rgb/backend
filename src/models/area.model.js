import { pool } from '../config/db.js'

let iconColumn = null

/** El ícono se agregó después: la primera consulta crea la columna si falta. */
function ensureIconColumn() {
  iconColumn ||= pool
    .query("SHOW COLUMNS FROM areas LIKE 'icon_key'")
    .then(([rows]) => rows.length || pool.query("ALTER TABLE areas ADD COLUMN icon_key VARCHAR(40) NOT NULL DEFAULT '' AFTER cover_image_url"))
    .catch((error) => {
      iconColumn = null
      if (error.code !== 'ER_DUP_FIELDNAME') throw error
    })
  return iconColumn
}

export async function listAreas({ includeInactive = false } = {}) {
  const sql = `SELECT * FROM areas ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY sort_order ASC, title ASC`
  const [rows] = await pool.query(sql)
  return rows
}

export async function findAreaBySlug(slug, { includeInactive = false } = {}) {
  const sql = includeInactive
    ? 'SELECT * FROM areas WHERE slug = ? LIMIT 1'
    : 'SELECT * FROM areas WHERE slug = ? AND is_active = 1 LIMIT 1'
  const [rows] = await pool.query(sql, [slug])
  return rows[0] ?? null
}

export async function findAreaById(id) {
  const [rows] = await pool.query('SELECT * FROM areas WHERE id = ? LIMIT 1', [id])
  return rows[0] ?? null
}

export async function findAreaByTitle(title) {
  const t = String(title || '').trim()
  if (!t) return null
  const [rows] = await pool.query('SELECT * FROM areas WHERE title = ? LIMIT 1', [t])
  return rows[0] ?? null
}

export async function createAreaRow({
  slug,
  title,
  description,
  coverImageUrl = '',
  iconKey = '',
  sortOrder = 0,
  isActive = 1,
}) {
  await ensureIconColumn()
  const [result] = await pool.query(
    `INSERT INTO areas (slug, title, description, cover_image_url, icon_key, sort_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [slug, title, description, coverImageUrl, iconKey, sortOrder, isActive ? 1 : 0],
  )
  return findAreaById(result.insertId)
}

export async function updateAreaRow(id, data) {
  const fields = []
  const values = []
  if (data.slug !== undefined) {
    fields.push('slug = ?')
    values.push(data.slug)
  }
  if (data.title !== undefined) {
    fields.push('title = ?')
    values.push(data.title)
  }
  if (data.description !== undefined) {
    fields.push('description = ?')
    values.push(data.description)
  }
  if (data.coverImageUrl !== undefined) {
    fields.push('cover_image_url = ?')
    values.push(data.coverImageUrl)
  }
  if (data.iconKey !== undefined) {
    await ensureIconColumn()
    fields.push('icon_key = ?')
    values.push(data.iconKey)
  }
  if (data.sortOrder !== undefined) {
    fields.push('sort_order = ?')
    values.push(data.sortOrder)
  }
  if (data.isActive !== undefined) {
    fields.push('is_active = ?')
    values.push(data.isActive ? 1 : 0)
  }
  if (fields.length === 0) return findAreaById(id)
  values.push(id)
  await pool.query(`UPDATE areas SET ${fields.join(', ')} WHERE id = ?`, values)
  return findAreaById(id)
}

export async function deleteAreaRow(id) {
  const [result] = await pool.query('DELETE FROM areas WHERE id = ?', [id])
  return result.affectedRows > 0
}

/** Ordenar la lista no cuenta como editar: no cambia la fecha de cada área. */
export async function saveAreaOrder(ids) {
  await pool.query(
    `UPDATE areas SET sort_order = CASE id ${ids.map(() => 'WHEN ? THEN ?').join(' ')} END, updated_at = updated_at WHERE id IN (?)`,
    [...ids.flatMap((id, i) => [id, (i + 1) * 10]), ids],
  )
}

/** Lo que se nombra dentro de cada área visible, para encontrarla por lo que resuelve. */
export async function listAreaContents() {
  const [profiles] = await pool.query(
    `SELECT p.slug, p.services_json, p.schools_json, p.tramites_json
     FROM area_profiles p INNER JOIN areas a ON a.slug = p.slug AND a.is_active = 1`,
  )
  const [offices] = await pool.query(
    `SELECT o.area_slug, o.office_slug, o.name
     FROM area_offices o INNER JOIN areas a ON a.slug = o.area_slug AND a.is_active = 1
     ORDER BY o.sort_order ASC, o.id ASC`,
  )
  return { profiles, offices }
}
