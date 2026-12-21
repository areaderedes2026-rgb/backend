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
