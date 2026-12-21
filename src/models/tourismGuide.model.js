import { pool } from '../config/db.js'

export async function ensureTourismGuideTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tourism_guide_content (
      id TINYINT NOT NULL PRIMARY KEY,
      content_json LONGTEXT NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    )
  `)
}

function parseJson(value, fallback) {
  if (value == null) return fallback
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

export async function getTourismGuideRow() {
  await ensureTourismGuideTable()
  const [rows] = await pool.query('SELECT * FROM tourism_guide_content WHERE id = 1 LIMIT 1')
  if (!rows[0]) return null
  return { ...parseJson(rows[0].content_json, {}), updatedAt: rows[0].updated_at }
}

export async function upsertTourismGuideRow(content) {
  await ensureTourismGuideTable()
  await pool.query(
    `INSERT INTO tourism_guide_content (id, content_json)
     VALUES (1, ?)
     ON DUPLICATE KEY UPDATE content_json = VALUES(content_json), updated_at = CURRENT_TIMESTAMP(3)`,
    [JSON.stringify(content)],
  )
  return getTourismGuideRow()
}
