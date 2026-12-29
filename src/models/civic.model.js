import { randomUUID } from 'node:crypto'
import { pool } from '../config/db.js'
import { REPORT_CATEGORY_SEED } from '../data/reportCategories.js'
import { inTransaction } from '../utils/transaction.js'

const MAX_LISTED = 3000

let ready = null

/** Crea las tablas una sola vez por arranque. */
export function ensureCivicTables() {
  ready ??= prepareTables().catch((error) => {
    ready = null
    throw error
  })
  return ready
}

/** `true` si la columna no existía. */
async function addColumn(table, definition) {
  try {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN ${definition}`)
    return true
  } catch (error) {
    if (error.code === 'ER_DUP_FIELDNAME') return false
    throw error
  }
}

async function prepareTables() {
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
    CREATE TABLE IF NOT EXISTS civic_report_events (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      report_id INT UNSIGNED NOT NULL,
      status VARCHAR(32) NOT NULL,
      message VARCHAR(800) NOT NULL DEFAULT '',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      CONSTRAINT fk_civic_event FOREIGN KEY (report_id) REFERENCES civic_reports(id) ON DELETE CASCADE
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
  // `ip_hash` identifica a quien vota; `origin_hash`, la conexión, que puede ser de muchas personas.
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
  await addColumn('civic_poll_votes', 'origin_hash VARCHAR(64) NULL')
  // Un mismo envío repetido (se cortó la conexión y se reintentó) no crea dos reportes.
  await addColumn('civic_reports', 'client_token VARCHAR(64) NULL UNIQUE')
  if (await addColumn('civic_reports', 'resolved_at DATETIME(3) NULL')) {
    await pool.query("UPDATE civic_reports SET resolved_at = updated_at, updated_at = updated_at WHERE status = 'resolved'")
  }

  // Los tipos de fábrica se cargan una sola vez: después manda lo que se edite en el panel.
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM civic_report_categories')
  if (!n) {
    await pool.query('INSERT IGNORE INTO civic_report_categories (slug, name, icon, area_name, sort_order) VALUES ?', [
      REPORT_CATEGORY_SEED.map((cat) => [cat.slug, cat.name, cat.icon, cat.area, cat.sortOrder]),
    ])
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

/* Tipos de reporte */

export async function listReportCategories({ onlyActive = false } = {}) {
  await ensureCivicTables()
  const [rows] = await pool.query(
    `SELECT c.*, (SELECT COUNT(*) FROM civic_reports r WHERE r.category_slug = c.slug) AS reports
     FROM civic_report_categories c ${onlyActive ? 'WHERE c.is_active = 1' : ''} ORDER BY c.sort_order, c.name`,
  )
  return rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    icon: row.icon,
    areaName: row.area_name || '',
    isActive: Boolean(Number(row.is_active)),
    sortOrder: Number(row.sort_order) || 0,
    reports: Number(row.reports) || 0,
  }))
}

export async function insertReportCategory(data) {
  await pool.query(
    `INSERT INTO civic_report_categories (slug, name, icon, area_name, is_active, sort_order)
     SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 10 FROM civic_report_categories`,
    [data.slug, data.name, data.icon, data.areaName, data.isActive ? 1 : 0],
  )
}

export async function updateReportCategory(slug, data) {
  await pool.query('UPDATE civic_report_categories SET name = ?, icon = ?, area_name = ?, is_active = ? WHERE slug = ?', [
    data.name,
    data.icon,
    data.areaName,
    data.isActive ? 1 : 0,
    slug,
  ])
}

export async function deleteReportCategory(slug) {
  await pool.query('DELETE FROM civic_report_categories WHERE slug = ?', [slug])
}

export function sortReportCategories(slugs) {
  return inTransaction(async (conn) => {
    for (const [i, slug] of slugs.entries()) {
      await conn.query('UPDATE civic_report_categories SET sort_order = ? WHERE slug = ?', [(i + 1) * 10, slug])
    }
  })
}

/* Reportes */

const REPORT_JOIN = `
  SELECT r.*, c.name AS category_name, c.icon AS category_icon
  FROM civic_reports r
  LEFT JOIN civic_report_categories c ON c.slug = r.category_slug
`

function mapReport(row, events = []) {
  return {
    id: row.id,
    code: row.public_code,
    categorySlug: row.category_slug,
    categoryName: row.category_name || '',
    categoryIcon: row.category_icon || 'dot',
    status: row.status,
    lat: Number(row.lat),
    lng: Number(row.lng),
    address: row.address || '',
    neighborhoodId: row.neighborhood_id || '',
    description: row.description || '',
    photos: parseJson(row.photos_json, []),
    contactName: row.contact_name || '',
    contactPhone: row.contact_phone || '',
    contactEmail: row.contact_email || '',
    publicReply: row.public_reply || '',
    resolutionPhoto: row.resolution_photo || '',
    dismissedReason: row.dismissed_reason || '',
    internalNotes: row.internal_notes || '',
    assignedArea: row.assigned_area || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    history: readHistory(row, events),
  }
}

/** Los reportes de antes no tienen los pasos guardados: se muestran el inicio y el estado actual. */
function readHistory(row, events) {
  const steps = [{ status: 'received', message: '', at: row.created_at }]
  if (events.length) return [...steps, ...events.map((event) => ({ status: event.status, message: event.message, at: event.created_at }))]
  if (row.status !== 'received') {
    steps.push({ status: row.status, message: (row.status === 'dismissed' ? row.dismissed_reason : row.public_reply) || '', at: row.updated_at })
  }
  return steps
}

async function findReport(where, value) {
  await ensureCivicTables()
  const [rows] = await pool.query(`${REPORT_JOIN} WHERE ${where} = ? LIMIT 1`, [value])
  if (!rows[0]) return null
  const [events] = await pool.query('SELECT * FROM civic_report_events WHERE report_id = ? ORDER BY id', [rows[0].id])
  return mapReport(rows[0], events)
}

export const findReportById = (id) => findReport('r.id', id)
export const findReportByCode = (code) => findReport('r.public_code', code)
export const findReportByToken = (token) => findReport('r.client_token', token)

export async function createReportRow(data) {
  await ensureCivicTables()
  const id = await inTransaction(async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO civic_reports
        (public_code, category_slug, lat, lng, address, neighborhood_id, description, photos_json,
         contact_name, contact_phone, contact_email, assigned_area, ip_hash, client_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        randomUUID().slice(0, 24),
        data.categorySlug,
        data.lat,
        data.lng,
        data.address,
        data.neighborhoodId || null,
        data.description,
        JSON.stringify(data.photos),
        data.contactName || null,
        data.contactPhone || null,
        data.contactEmail || null,
        data.assignedArea || null,
        data.originHash,
        data.clientToken || null,
      ],
    )
    // El número sale del id: no se repite aunque lleguen dos a la vez o se borre el último.
    const code = `R-${new Date().getFullYear()}-${String(result.insertId).padStart(5, '0')}`
    await conn.query('UPDATE civic_reports SET public_code = ? WHERE id = ?', [code, result.insertId])
    return result.insertId
  })
  return findReportById(id)
}

export async function listReports({ status, categorySlug, neighborhoodId } = {}) {
  await ensureCivicTables()
  const filters = Object.entries({ 'r.status': status, 'r.category_slug': categorySlug, 'r.neighborhood_id': neighborhoodId }).filter(([, value]) => value)
  const [rows] = await pool.query(
    `${REPORT_JOIN} ${filters.length ? `WHERE ${filters.map(([column]) => `${column} = ?`).join(' AND ')}` : ''}
     ORDER BY r.created_at DESC, r.id DESC LIMIT ${MAX_LISTED}`,
    filters.map(([, value]) => String(value)),
  )
  return rows.map((row) => mapReport(row))
}

export async function countNewReports() {
  await ensureCivicTables()
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM civic_reports WHERE status = 'received'")
  return Number(n) || 0
}

/** `change(actual)` devuelve los datos nuevos y, si es algo que el vecino tiene que ver, el paso a guardar. */
export async function changeReport(id, change) {
  await ensureCivicTables()
  const current = await findReportById(id)
  if (!current) return null
  await inTransaction(async (conn) => {
    const [[row]] = await conn.query('SELECT * FROM civic_reports WHERE id = ? FOR UPDATE', [id])
    if (!row) return
    const { data, step } = change(mapReport(row))
    await conn.query(
      `UPDATE civic_reports SET category_slug = ?, status = ?, assigned_area = ?, public_reply = ?, resolution_photo = ?,
         dismissed_reason = ?, internal_notes = ?,
         resolved_at = IF(? = 'resolved', COALESCE(resolved_at, CURRENT_TIMESTAMP(3)), NULL)
       WHERE id = ?`,
      [
        data.categorySlug,
        data.status,
        data.assignedArea,
        data.publicReply,
        data.resolutionPhoto,
        data.dismissedReason,
        data.internalNotes,
        data.status,
        id,
      ],
    )
    if (step) await conn.query('INSERT INTO civic_report_events (report_id, status, message) VALUES (?, ?, ?)', [id, step.status, step.message])
  })
  return { before: current, after: await findReportById(id) }
}

export async function deleteReport(id) {
  await ensureCivicTables()
  const [result] = await pool.query('DELETE FROM civic_reports WHERE id = ?', [id])
  return result.affectedRows > 0
}

/** Los que no correspondían no cuentan como pedidos. */
export async function reportsStats() {
  await ensureCivicTables()
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS received, SUM(status = 'resolved') AS resolved,
       AVG(CASE WHEN status = 'resolved' THEN TIMESTAMPDIFF(HOUR, created_at, resolved_at) END) AS avgHours
     FROM civic_reports WHERE status <> 'dismissed'`,
  )
  return {
    received: Number(row.received) || 0,
    resolved: Number(row.resolved) || 0,
    avgHours: row.avgHours == null ? null : Number(row.avgHours),
  }
}

export async function countReportsByOrigin(originHash, hours) {
  await ensureCivicTables()
  const [[{ n }]] = await pool.query(
    'SELECT COUNT(*) AS n FROM civic_reports WHERE ip_hash = ? AND created_at >= CURRENT_TIMESTAMP(3) - INTERVAL ? HOUR',
    [originHash, hours],
  )
  return Number(n) || 0
}

/* Encuestas */

function mapPoll(row, options) {
  return {
    id: String(row.id),
    question: row.question,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    isActive: Boolean(Number(row.is_active)),
    isFeatured: Boolean(Number(row.is_featured)),
    resultsMode: row.results_mode || 'after_vote',
    options: options.map((o) => ({ id: String(o.id), label: o.label, votes: Number(o.votes) || 0 })),
    updatedAt: row.updated_at,
  }
}

export async function listPolls() {
  await ensureCivicTables()
  const [polls] = await pool.query('SELECT * FROM civic_polls ORDER BY is_featured DESC, opens_at DESC, id DESC')
  const [options] = await pool.query('SELECT * FROM civic_poll_options ORDER BY sort_order, id')
  return polls.map((poll) => mapPoll(poll, options.filter((o) => o.poll_id === poll.id)))
}

export async function findPollById(id) {
  await ensureCivicTables()
  const [[row]] = await pool.query('SELECT * FROM civic_polls WHERE id = ?', [id])
  if (!row) return null
  const [options] = await pool.query('SELECT * FROM civic_poll_options WHERE poll_id = ? ORDER BY sort_order, id', [id])
  return mapPoll(row, options)
}

const pollValues = (data) => [data.question, data.opensAt, data.closesAt, data.isActive ? 1 : 0, data.isFeatured ? 1 : 0, data.resultsMode]

/** Una sola encuesta va primero en el inicio. */
async function keepOneFeatured(conn, id, data) {
  if (data.isFeatured) await conn.query('UPDATE civic_polls SET is_featured = 0 WHERE is_featured = 1 AND id <> ?', [id])
}

export async function createPollRow(data) {
  await ensureCivicTables()
  const id = await inTransaction(async (conn) => {
    const [result] = await conn.query(
      'INSERT INTO civic_polls (question, opens_at, closes_at, is_active, is_featured, results_mode) VALUES (?, ?, ?, ?, ?, ?)',
      pollValues(data),
    )
    await conn.query('INSERT INTO civic_poll_options (poll_id, label, sort_order) VALUES ?', [
      data.options.map((option, i) => [result.insertId, option.label, i]),
    ])
    await keepOneFeatured(conn, result.insertId, data)
    return result.insertId
  })
  return findPollById(id)
}

/** `read(actual)` valida contra lo que hay guardado en ese momento, con los votos al día. */
export async function changePoll(id, read) {
  await ensureCivicTables()
  const found = await inTransaction(async (conn) => {
    const [[row]] = await conn.query('SELECT * FROM civic_polls WHERE id = ? FOR UPDATE', [id])
    if (!row) return false
    const [saved] = await conn.query('SELECT * FROM civic_poll_options WHERE poll_id = ? ORDER BY sort_order, id FOR UPDATE', [id])
    const data = read(mapPoll(row, saved))
    await conn.query(
      'UPDATE civic_polls SET question = ?, opens_at = ?, closes_at = ?, is_active = ?, is_featured = ?, results_mode = ? WHERE id = ?',
      [...pollValues(data), id],
    )
    // Las opciones que siguen conservan su id, y con él sus votos.
    const kept = data.options.map((option) => option.id).filter(Boolean)
    const gone = saved.filter((option) => !kept.includes(String(option.id))).map((option) => option.id)
    if (gone.length) await conn.query('DELETE FROM civic_poll_options WHERE id IN (?)', [gone])
    for (const [i, option] of data.options.entries()) {
      if (option.id) await conn.query('UPDATE civic_poll_options SET label = ?, sort_order = ? WHERE id = ?', [option.label, i, option.id])
      else await conn.query('INSERT INTO civic_poll_options (poll_id, label, sort_order) VALUES (?, ?, ?)', [id, option.label, i])
    }
    await keepOneFeatured(conn, id, data)
    return true
  })
  return found ? findPollById(id) : null
}

export async function deletePoll(id) {
  await ensureCivicTables()
  const [result] = await pool.query('DELETE FROM civic_polls WHERE id = ?', [id])
  return result.affectedRows > 0
}

/** Lo que votó esta persona: { idEncuesta: idOpción }. */
export async function votesOf(voter) {
  await ensureCivicTables()
  const [rows] = await pool.query('SELECT poll_id, option_id FROM civic_poll_votes WHERE ip_hash = ?', [voter])
  return Object.fromEntries(rows.map((row) => [String(row.poll_id), String(row.option_id)]))
}

/** 'ok', 'repeated' si ya votó o 'crowded' si salieron demasiados votos de la misma conexión. */
export async function addVote({ pollId, optionId, voter, origin, maxPerOrigin }) {
  try {
    return await inTransaction(async (conn) => {
      await conn.query('SELECT id FROM civic_polls WHERE id = ? FOR UPDATE', [pollId])
      const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM civic_poll_votes WHERE poll_id = ? AND origin_hash = ? AND ip_hash <> ?', [
        pollId,
        origin,
        voter,
      ])
      if (n >= maxPerOrigin) return 'crowded'
      await conn.query('INSERT INTO civic_poll_votes (poll_id, ip_hash, option_id, origin_hash) VALUES (?, ?, ?, ?)', [pollId, voter, optionId, origin])
      await conn.query('UPDATE civic_poll_options SET votes = votes + 1 WHERE id = ? AND poll_id = ?', [optionId, pollId])
      return 'ok'
    })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return 'repeated'
    throw error
  }
}
