import { pool } from '../config/db.js'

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

export async function ensureHomeLiveTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS home_live_content (
      id TINYINT NOT NULL PRIMARY KEY,
      content_json LONGTEXT NOT NULL,
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    )
  `)
}

function mapRow(row) {
  if (!row) return null
  const content = parseJsonSafe(row.content_json, {})
  return {
    ...content,
    updatedAt: row.updated_at,
  }
}

export async function getHomeLiveContentRow() {
  await ensureHomeLiveTable()
  const [rows] = await pool.query('SELECT * FROM home_live_content WHERE id = 1 LIMIT 1')
  return mapRow(rows[0] ?? null)
}

export async function upsertHomeLiveContentRow(payload) {
  await ensureHomeLiveTable()
  const { expectedUpdatedAt, forceOverwrite, ...content } = payload
  await pool.query(
    `INSERT INTO home_live_content (id, content_json)
     VALUES (1, ?)
     ON DUPLICATE KEY UPDATE
       content_json = VALUES(content_json),
       updated_at = CURRENT_TIMESTAMP(3)`,
    [JSON.stringify(content)],
  )
  return getHomeLiveContentRow()
}
