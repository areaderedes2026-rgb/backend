import { pool } from '../config/db.js'

let taxonomyReady = false

export async function ensureCategoryTaxonomyColumns() {
  if (taxonomyReady) return
  const [cols] = await pool.query(`SHOW COLUMNS FROM categories`)
  const names = new Set(cols.map((c) => c.Field))
  if (!names.has('kind')) {
    await pool.query(
      `ALTER TABLE categories
       ADD COLUMN kind ENUM('principal','tag') NOT NULL DEFAULT 'tag' AFTER slug`,
    )
  }
  if (!names.has('show_on_home')) {
    await pool.query(
      `ALTER TABLE categories
       ADD COLUMN show_on_home TINYINT(1) NOT NULL DEFAULT 0 AFTER kind`,
    )
  }
  if (!names.has('home_order')) {
    await pool.query(
      `ALTER TABLE categories
       ADD COLUMN home_order INT NOT NULL DEFAULT 0 AFTER show_on_home`,
    )
  }
  taxonomyReady = true
}

export async function listCategories() {
  await ensureCategoryTaxonomyColumns()
  const [rows] = await pool.query(
    `SELECT id, name, slug, kind, show_on_home, home_order, sort_order, created_at, updated_at
     FROM categories
     ORDER BY kind ASC, home_order ASC, sort_order ASC, name ASC`,
  )
  return rows
}

export async function findCategoryById(id) {
  const [rows] = await pool.query(
    'SELECT * FROM categories WHERE id = ? LIMIT 1',
    [id],
  )
  return rows[0] ?? null
}

export async function findCategoryBySlug(slug) {
  const [rows] = await pool.query(
    'SELECT * FROM categories WHERE slug = ? LIMIT 1',
    [slug],
  )
  return rows[0] ?? null
}

export async function findCategoryByName(name) {
  const n = String(name || '').trim()
  if (!n) return null
  const [rows] = await pool.query(
    'SELECT * FROM categories WHERE name = ? LIMIT 1',
    [n],
  )
  return rows[0] ?? null
}

export async function createCategoryRow({
  name,
  slug,
  sortOrder = 0,
  kind = 'tag',
  showOnHome = false,
  homeOrder = 0,
}) {
  await ensureCategoryTaxonomyColumns()
  const [result] = await pool.query(
    `INSERT INTO categories (name, slug, kind, show_on_home, home_order, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [name, slug, kind === 'principal' ? 'principal' : 'tag', showOnHome ? 1 : 0, homeOrder, sortOrder],
  )
  return findCategoryById(result.insertId)
}

export async function updateCategoryRow(id, data) {
  const fields = []
  const values = []
  if (data.name !== undefined) {
    fields.push('name = ?')
    values.push(data.name)
  }
  if (data.slug !== undefined) {
    fields.push('slug = ?')
    values.push(data.slug)
  }
  if (data.sortOrder !== undefined) {
    fields.push('sort_order = ?')
    values.push(data.sortOrder)
  }
  if (data.kind !== undefined) {
    fields.push('kind = ?')
    values.push(data.kind === 'principal' ? 'principal' : 'tag')
  }
  if (data.showOnHome !== undefined) {
    fields.push('show_on_home = ?')
    values.push(data.showOnHome ? 1 : 0)
  }
  if (data.homeOrder !== undefined) {
    fields.push('home_order = ?')
    values.push(Number(data.homeOrder) || 0)
  }
  if (fields.length === 0) return findCategoryById(id)
  values.push(id)
  await pool.query(`UPDATE categories SET ${fields.join(', ')} WHERE id = ?`, values)
  return findCategoryById(id)
}

export async function deleteCategoryRow(id) {
  const [result] = await pool.query('DELETE FROM categories WHERE id = ?', [id])
  return result.affectedRows > 0
}

/** Marca las 8 categorías conocidas como principales. No convierte ni borra el resto. */
export async function markKnownPrincipalCategories(names = []) {
  await ensureCategoryTaxonomyColumns()
  let order = 10
  for (const name of names) {
    const show = order <= 60
    await pool.query(
      `UPDATE categories
       SET kind = 'principal',
           show_on_home = ?,
           home_order = CASE WHEN home_order = 0 THEN ? ELSE home_order END
       WHERE name = ?`,
      [show ? 1 : 0, order, name],
    )
    order += 10
  }
}

export async function countNewsByCategoryId(categoryId) {
  const [[{ total }]] = await pool.query(
    'SELECT COUNT(*) AS total FROM news WHERE category_id = ?',
    [categoryId],
  )
  return Number(total)
}

/** Orden con el que se muestran las categorías principales. */
export async function reorderCategoryRows(ids) {
  await ensureCategoryTaxonomyColumns()
  for (const [i, id] of ids.entries()) {
    await pool.query('UPDATE categories SET home_order = ? WHERE id = ?', [(i + 1) * 10, id])
  }
}
