import { pool } from '../config/db.js'
import { REPORT_CATEGORY_SEED } from '../data/reportCategories.js'

export async function ensureCivicTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS civic_report_categories (
      slug VARCHAR(80) NOT NULL PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      icon VARCHAR(40) NOT NULL DEFAULT 'dot',
      area_name VARCHAR(160) NOT NULL DEFAULT '',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS civic_reports (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      public_code VARCHAR(24) NOT NULL UNIQUE,
      category_slug VARCHAR(80) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'received',
      lat DECIMAL(10,7) NOT NULL,
      lng DECIMAL(10,7) NOT NULL,
      address VARCHAR(220) NOT NULL DEFAULT '',
      neighborhood_id VARCHAR(80) NULL,
      description VARCHAR(800) NULL,
      photos_json TEXT NULL,
      contact_name VARCHAR(120) NULL,
      contact_phone VARCHAR(40) NULL,
      contact_email VARCHAR(180) NULL,
      public_reply VARCHAR(800) NULL,
      resolution_photo VARCHAR(2048) NULL,
      internal_notes TEXT NULL,
      assigned_area VARCHAR(160) NULL,
      ip_hash VARCHAR(64) NULL,
      dismissed_reason VARCHAR(280) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      INDEX idx_civic_status (status),
      INDEX idx_civic_cat (category_slug),
      INDEX idx_civic_hood (neighborhood_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS civic_polls (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      question VARCHAR(280) NOT NULL,
      opens_at DATETIME(3) NOT NULL,
      closes_at DATETIME(3) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      is_featured TINYINT(1) NOT NULL DEFAULT 0,
      results_mode VARCHAR(24) NOT NULL DEFAULT 'after_vote',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS civic_poll_options (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      poll_id INT UNSIGNED NOT NULL,
      label VARCHAR(180) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      votes INT UNSIGNED NOT NULL DEFAULT 0,
      CONSTRAINT fk_poll_opt FOREIGN KEY (poll_id) REFERENCES civic_polls(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS civic_poll_votes (
      poll_id INT UNSIGNED NOT NULL,
      ip_hash VARCHAR(64) NOT NULL,
      option_id INT UNSIGNED NOT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (poll_id, ip_hash),
      CONSTRAINT fk_poll_vote FOREIGN KEY (poll_id) REFERENCES civic_polls(id) ON DELETE CASCADE
    )
  `)

  for (const cat of REPORT_CATEGORY_SEED) {
    await pool.query(
      `INSERT INTO civic_report_categories (slug, name, icon, area_name, sort_order)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), area_name = VALUES(area_name), sort_order = VALUES(sort_order)`,
      [cat.slug, cat.name, cat.icon, cat.area, cat.sortOrder],
    )
  }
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

export function mapCategory(row) {
  return {
    slug: row.slug,
    name: row.name,
    icon: row.icon,
    areaName: row.area_name || '',
    isActive: Boolean(Number(row.is_active)),
    sortOrder: Number(row.sort_order) || 0,
  }
}

export function mapReportPublic(row) {
  if (!row) return null
  return {
    code: row.public_code,
    categorySlug: row.category_slug,
    categoryName: row.category_name || '',
    status: row.status,
    address: row.address || '',
    neighborhoodId: row.neighborhood_id || '',
    publicReply: row.public_reply || '',
    resolutionPhoto: row.resolution_photo || '',
    dismissedReason: row.dismissed_reason || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapReportAdmin(row) {
  if (!row) return null
  return {
    ...mapReportPublic(row),
    id: row.id,
    lat: Number(row.lat),
    lng: Number(row.lng),
    description: row.description || '',
    photos: parseJson(row.photos_json, []),
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    contactEmail: row.contact_email || '',
    internalNotes: row.internal_notes || '',
    assignedArea: row.assigned_area || '',
  }
}

export async function listReportCategories({ onlyActive = false } = {}) {
  await ensureCivicTables()
  const where = onlyActive ? 'WHERE is_active = 1' : ''
  const [rows] = await pool.query(
    `SELECT * FROM civic_report_categories ${where} ORDER BY sort_order ASC`,
  )
  return rows.map(mapCategory)
}

export async function upsertReportCategory(data) {
  await ensureCivicTables()
  await pool.query(
    `INSERT INTO civic_report_categories (slug, name, icon, area_name, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), area_name = VALUES(area_name),
       is_active = VALUES(is_active), sort_order = VALUES(sort_order)`,
    [
      data.slug,
      data.name,
      data.icon || 'dot',
      data.areaName || '',
      data.isActive === false ? 0 : 1,
      Number(data.sortOrder) || 0,
    ],
  )
  const cats = await listReportCategories()
  return cats.find((c) => c.slug === data.slug)
}

const REPORT_JOIN = `
  SELECT r.*, c.name AS category_name
  FROM civic_reports r
  LEFT JOIN civic_report_categories c ON c.slug = r.category_slug
`

export async function nextReportCode() {
  const year = new Date().getFullYear()
  const [rows] = await pool.query(
    `SELECT public_code FROM civic_reports WHERE public_code LIKE ? ORDER BY id DESC LIMIT 1`,
    [`R-${year}-%`],
  )
  const last = rows[0]?.public_code || ''
  const n = Number(String(last).split('-')[2] || 0) + 1
  return `R-${year}-${String(n).padStart(5, '0')}`
}

export async function createReportRow(data) {
  await ensureCivicTables()
  const code = await nextReportCode()
  const [result] = await pool.query(
    `INSERT INTO civic_reports
      (public_code, category_slug, lat, lng, address, neighborhood_id, description, photos_json,
       contact_name, contact_phone, contact_email, assigned_area, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      code,
      data.categorySlug,
      data.lat,
      data.lng,
      data.address || '',
      data.neighborhoodId || null,
      data.description || '',
      JSON.stringify(data.photos || []),
      data.contactName || null,
      data.contactPhone || null,
      data.contactEmail || null,
      data.assignedArea || null,
      data.ipHash || null,
    ],
  )
  return findReportById(result.insertId)
}

export async function findReportById(id) {
  const [rows] = await pool.query(`${REPORT_JOIN} WHERE r.id = ? LIMIT 1`, [id])
  return mapReportAdmin(rows[0])
}

export async function findReportByCode(code) {
  const [rows] = await pool.query(`${REPORT_JOIN} WHERE r.public_code = ? LIMIT 1`, [code])
  return rows[0] || null
}

export async function listReportsAdmin(filters = {}) {
  await ensureCivicTables()
  const where = []
  const params = []
  if (filters.status) {
    where.push('r.status = ?')
    params.push(filters.status)
  }
  if (filters.categorySlug) {
    where.push('r.category_slug = ?')
    params.push(filters.categorySlug)
  }
  if (filters.neighborhoodId) {
    where.push('r.neighborhood_id = ?')
    params.push(filters.neighborhoodId)
  }
  if (filters.from) {
    where.push('r.created_at >= ?')
    params.push(filters.from)
  }
  if (filters.to) {
    where.push('r.created_at <= ?')
    params.push(filters.to)
  }
  const sql = `${REPORT_JOIN} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.created_at DESC LIMIT 400`
  const [rows] = await pool.query(sql, params)
  return rows.map(mapReportAdmin)
}

export async function countNewReports() {
  await ensureCivicTables()
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM civic_reports WHERE status = 'received'`,
  )
  return Number(rows[0]?.n) || 0
}

export async function updateReportRow(id, data) {
  const fields = []
  const params = []
  const map = {
    status: 'status',
    publicReply: 'public_reply',
    resolutionPhoto: 'resolution_photo',
    internalNotes: 'internal_notes',
    assignedArea: 'assigned_area',
    dismissedReason: 'dismissed_reason',
  }
  for (const [k, col] of Object.entries(map)) {
    if (data[k] !== undefined) {
      fields.push(`${col} = ?`)
      params.push(data[k])
    }
  }
  if (!fields.length) return findReportById(id)
  params.push(id)
  await pool.query(`UPDATE civic_reports SET ${fields.join(', ')} WHERE id = ?`, params)
  return findReportById(id)
}

export async function reportsStats() {
  await ensureCivicTables()
  const [rows] = await pool.query(
    `SELECT
      COUNT(*) AS received,
      SUM(status = 'resolved') AS resolved,
      AVG(CASE WHEN status = 'resolved' THEN TIMESTAMPDIFF(HOUR, created_at, updated_at) END) AS avgHours
     FROM civic_reports`,
  )
  return {
    received: Number(rows[0]?.received) || 0,
    resolved: Number(rows[0]?.resolved) || 0,
    avgHours: rows[0]?.avgHours != null ? Number(rows[0].avgHours) : null,
  }
}

export async function countReportsByIpSince(ipHash, sinceIso) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM civic_reports WHERE ip_hash = ? AND created_at >= ?`,
    [ipHash, sinceIso],
  )
  return Number(rows[0]?.n) || 0
}

function mapPoll(row, options = []) {
  return {
    id: String(row.id),
    question: row.question,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    isActive: Boolean(Number(row.is_active)),
    isFeatured: Boolean(Number(row.is_featured)),
    resultsMode: row.results_mode || 'after_vote',
    options: options.map((o) => ({
      id: String(o.id),
      label: o.label,
      sortOrder: Number(o.sort_order) || 0,
      votes: Number(o.votes) || 0,
    })),
    updatedAt: row.updated_at,
  }
}

export async function listPolls({ includeInactive = false } = {}) {
  await ensureCivicTables()
  const where = includeInactive ? '' : 'WHERE is_active = 1'
  const [polls] = await pool.query(`SELECT * FROM civic_polls ${where} ORDER BY is_featured DESC, opens_at DESC`)
  if (!polls.length) return []
  const ids = polls.map((p) => p.id)
  const [opts] = await pool.query(
    `SELECT * FROM civic_poll_options WHERE poll_id IN (${ids.map(() => '?').join(',')}) ORDER BY sort_order ASC`,
    ids,
  )
  const byPoll = new Map()
  for (const o of opts) {
    const arr = byPoll.get(o.poll_id) || []
    arr.push(o)
    byPoll.set(o.poll_id, arr)
  }
  return polls.map((p) => mapPoll(p, byPoll.get(p.id) || []))
}

export async function findPollById(id) {
  const [rows] = await pool.query(`SELECT * FROM civic_polls WHERE id = ? LIMIT 1`, [id])
  if (!rows[0]) return null
  const [opts] = await pool.query(
    `SELECT * FROM civic_poll_options WHERE poll_id = ? ORDER BY sort_order ASC`,
    [id],
  )
  return mapPoll(rows[0], opts)
}

export async function createPollRow(data) {
  await ensureCivicTables()
  const [result] = await pool.query(
    `INSERT INTO civic_polls (question, opens_at, closes_at, is_active, is_featured, results_mode)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      data.question,
      data.opensAt,
      data.closesAt,
      data.isActive === false ? 0 : 1,
      data.isFeatured ? 1 : 0,
      data.resultsMode || 'after_vote',
    ],
  )
  for (const [i, opt] of (data.options || []).entries()) {
    await pool.query(
      `INSERT INTO civic_poll_options (poll_id, label, sort_order) VALUES (?, ?, ?)`,
      [result.insertId, opt.label, i],
    )
  }
  return findPollById(result.insertId)
}

export async function updatePollRow(id, data) {
  await pool.query(
    `UPDATE civic_polls SET question = ?, opens_at = ?, closes_at = ?, is_active = ?, is_featured = ?, results_mode = ?
     WHERE id = ?`,
    [
      data.question,
      data.opensAt,
      data.closesAt,
      data.isActive === false ? 0 : 1,
      data.isFeatured ? 1 : 0,
      data.resultsMode || 'after_vote',
      id,
    ],
  )
  if (Array.isArray(data.options)) {
    await pool.query(`DELETE FROM civic_poll_options WHERE poll_id = ?`, [id])
    for (const [i, opt] of data.options.entries()) {
      await pool.query(
        `INSERT INTO civic_poll_options (poll_id, label, sort_order, votes) VALUES (?, ?, ?, ?)`,
        [id, opt.label, i, Number(opt.votes) || 0],
      )
    }
  }
  return findPollById(id)
}

export async function hasVoted(pollId, ipHash) {
  const [rows] = await pool.query(
    `SELECT 1 FROM civic_poll_votes WHERE poll_id = ? AND ip_hash = ? LIMIT 1`,
    [pollId, ipHash],
  )
  return rows.length > 0
}

export async function addVote(pollId, optionId, ipHash) {
  await pool.query(
    `INSERT INTO civic_poll_votes (poll_id, ip_hash, option_id) VALUES (?, ?, ?)`,
    [pollId, ipHash, optionId],
  )
  await pool.query(`UPDATE civic_poll_options SET votes = votes + 1 WHERE id = ? AND poll_id = ?`, [
    optionId,
    pollId,
  ])
  return findPollById(pollId)
}
