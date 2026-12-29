import { pool } from '../config/db.js'

export const WORK_STATUSES = ['planificada', 'en_ejecucion', 'pausada', 'por_inaugurar', 'finalizada']
export const WORK_TYPES = ['pavimentacion', 'iluminacion', 'edificio', 'espacio_verde', 'deporte', 'agua_cloacas', 'otra']
export const DEFAULT_AREA = 'Secretaría de Obras y Servicios Públicos'

/** Primero las destacadas; después lo que se está haciendo, y al final lo terminado. */
const ORDER = `ORDER BY w.is_featured DESC,
  FIELD(w.status, 'en_ejecucion', 'por_inaugurar', 'planificada', 'pausada', 'finalizada'),
  w.updated_at DESC, w.id DESC`

/** Notas internas que quedaron publicadas en las dos primeras obras. */
const DRAFT_TEXTS = [
  [
    'Obra de pavimentación en el barrio Alto El Milagro, relevada a partir de las noticias municipales publicadas. El porcentaje de avance se cargará cuando haya un parte oficial.',
    'Obra de pavimentación en el barrio Alto El Milagro.',
  ],
  [
    'Construcción del tinglado y la cancha de pádel en el Complejo Deportivo. Cargada como borrador desde las noticias existentes, sin porcentaje estimado.',
    'Construcción del tinglado y la cancha de pádel en el Complejo Deportivo.',
  ],
]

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

/** Crea las tablas una sola vez por arranque. */
export function ensureWorksTables() {
  ready ??= prepareTables().catch((error) => {
    ready = null
    throw error
  })
  return ready
}

async function prepareTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public_works (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(220) NOT NULL,
      slug VARCHAR(240) NOT NULL UNIQUE,
      description MEDIUMTEXT NULL,
      status ENUM('planificada','en_ejecucion','pausada','por_inaugurar','finalizada')
        NOT NULL DEFAULT 'planificada',
      progress TINYINT UNSIGNED NULL,
      start_date DATE NULL,
      end_date DATE NULL,
      lat DECIMAL(10,7) NULL,
      lng DECIMAL(10,7) NULL,
      area_name VARCHAR(180) NOT NULL DEFAULT 'Secretaría de Obras y Servicios Públicos',
      work_type ENUM('pavimentacion','iluminacion','edificio','espacio_verde','deporte','agua_cloacas','otra')
        NOT NULL DEFAULT 'otra',
      image_url VARCHAR(2048) NULL,
      gallery_json LONGTEXT NULL,
      budget VARCHAR(120) NULL,
      funding_source VARCHAR(220) NULL,
      location_label VARCHAR(180) NULL,
      is_featured TINYINT(1) NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 0,
      is_visible TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public_work_neighborhoods (
      work_id INT UNSIGNED NOT NULL,
      neighborhood_id VARCHAR(80) NOT NULL,
      PRIMARY KEY (work_id, neighborhood_id),
      CONSTRAINT fk_work_hood FOREIGN KEY (work_id)
        REFERENCES public_works(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public_work_news (
      work_id INT UNSIGNED NOT NULL,
      news_id INT NOT NULL,
      PRIMARY KEY (work_id, news_id),
      CONSTRAINT fk_work_news FOREIGN KEY (work_id)
        REFERENCES public_works(id) ON DELETE CASCADE
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public_work_updates (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      work_id INT UNSIGNED NOT NULL,
      occurred_at DATE NOT NULL,
      progress TINYINT UNSIGNED NULL,
      note VARCHAR(280) NULL,
      photos_json LONGTEXT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      CONSTRAINT fk_work_upd FOREIGN KEY (work_id)
        REFERENCES public_works(id) ON DELETE CASCADE
    )
  `)
  for (const [draft, clean] of DRAFT_TEXTS) {
    await pool.query('UPDATE public_works SET description = ? WHERE description = ?', [clean, draft])
  }
}

/** Una columna DATE llega como medianoche local: se lee con esa misma hora. */
function dayOf(value) {
  if (!value) return null
  if (typeof value === 'string') return value.slice(0, 10)
  const two = (n) => String(n).padStart(2, '0')
  return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`
}

function mapUpdate(row) {
  return {
    id: String(row.id),
    occurredAt: dayOf(row.occurred_at),
    progress: row.progress == null ? null : Number(row.progress),
    note: row.note || '',
    photos: parseJson(row.photos_json, []),
  }
}

function mapWork(row, { neighborhoodIds = [], newsIds = [], updates = [] }) {
  return {
    id: String(row.id),
    title: row.title,
    slug: row.slug,
    description: row.description || '',
    status: row.status,
    progress: row.progress == null ? null : Number(row.progress),
    startDate: dayOf(row.start_date),
    endDate: dayOf(row.end_date),
    lat: row.lat != null ? Number(row.lat) : null,
    lng: row.lng != null ? Number(row.lng) : null,
    areaName: row.area_name,
    workType: row.work_type,
    imageUrl: row.image_url || null,
    galleryUrls: parseJson(row.gallery_json, []),
    budget: row.budget || '',
    fundingSource: row.funding_source || '',
    locationLabel: row.location_label || '',
    isFeatured: Boolean(Number(row.is_featured)),
    isVisible: Boolean(Number(row.is_visible)),
    neighborhoodIds,
    newsIds,
    updates,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  }
}

const groupBy = (rows, read) => {
  const out = new Map()
  for (const row of rows) out.set(row.work_id, [...(out.get(row.work_id) || []), read(row)])
  return out
}

/** Suma barrios, noticias y avances de todas las obras en tres consultas. */
async function hydrate(rows) {
  if (!rows.length) return []
  const ids = rows.map((row) => row.id)
  const [[hoods], [news], [updates]] = await Promise.all([
    pool.query('SELECT work_id, neighborhood_id FROM public_work_neighborhoods WHERE work_id IN (?)', [ids]),
    pool.query('SELECT work_id, news_id FROM public_work_news WHERE work_id IN (?) ORDER BY news_id DESC', [ids]),
    pool.query('SELECT * FROM public_work_updates WHERE work_id IN (?) ORDER BY occurred_at DESC, id DESC', [ids]),
  ])
  const hoodsOf = groupBy(hoods, (row) => row.neighborhood_id)
  const newsOf = groupBy(news, (row) => Number(row.news_id))
  const updatesOf = groupBy(updates, mapUpdate)
  return rows.map((row) =>
    mapWork(row, { neighborhoodIds: hoodsOf.get(row.id), newsIds: newsOf.get(row.id), updates: updatesOf.get(row.id) }),
  )
}

export async function listWorks({ includeHidden = false, limit = 1000 } = {}) {
  await ensureWorksTables()
  const [rows] = await pool.query(`SELECT w.* FROM public_works w ${includeHidden ? '' : 'WHERE w.is_visible = 1'} ${ORDER} LIMIT ?`, [limit])
  return hydrate(rows)
}

export async function listWorksForNeighborhood(neighborhoodId) {
  await ensureWorksTables()
  const [rows] = await pool.query(
    `SELECT w.* FROM public_works w
     INNER JOIN public_work_neighborhoods n ON n.work_id = w.id
     WHERE w.is_visible = 1 AND n.neighborhood_id = ? ${ORDER}`,
    [neighborhoodId],
  )
  return hydrate(rows)
}

export async function findWorkBySlug(slug) {
  await ensureWorksTables()
  const [rows] = await pool.query('SELECT * FROM public_works WHERE slug = ? LIMIT 1', [slug])
  return (await hydrate(rows))[0] ?? null
}

export async function findWorkById(id) {
  await ensureWorksTables()
  const [rows] = await pool.query('SELECT * FROM public_works WHERE id = ? LIMIT 1', [id])
  return (await hydrate(rows))[0] ?? null
}

export async function isWorkSlugTaken(slug) {
  await ensureWorksTables()
  const [rows] = await pool.query('SELECT id FROM public_works WHERE slug = ? LIMIT 1', [slug])
  return rows.length > 0
}

const COLUMNS = {
  title: 'title',
  description: 'description',
  status: 'status',
  startDate: 'start_date',
  endDate: 'end_date',
  lat: 'lat',
  lng: 'lng',
  areaName: 'area_name',
  workType: 'work_type',
  imageUrl: 'image_url',
  galleryUrls: 'gallery_json',
  budget: 'budget',
  fundingSource: 'funding_source',
  locationLabel: 'location_label',
  isFeatured: 'is_featured',
  isVisible: 'is_visible',
}

function toRow(data) {
  return Object.fromEntries(
    Object.entries(COLUMNS).map(([key, column]) => [column, key === 'galleryUrls' ? JSON.stringify(data[key]) : data[key] === '' ? null : data[key]]),
  )
}

/** Los cambios de una obra se guardan todos o ninguno. */
async function inTransaction(task) {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const result = await task(conn)
    await conn.commit()
    return result
  } catch (error) {
    await conn.rollback()
    throw error
  } finally {
    conn.release()
  }
}

async function saveLinks(conn, workId, { neighborhoodIds, newsIds }) {
  await conn.query('DELETE FROM public_work_neighborhoods WHERE work_id = ?', [workId])
  await conn.query('DELETE FROM public_work_news WHERE work_id = ?', [workId])
  if (neighborhoodIds.length) {
    await conn.query('INSERT INTO public_work_neighborhoods (work_id, neighborhood_id) VALUES ?', [neighborhoodIds.map((id) => [workId, id])])
  }
  if (newsIds.length) {
    await conn.query('INSERT INTO public_work_news (work_id, news_id) VALUES ?', [newsIds.map((id) => [workId, id])])
  }
}

export async function createWorkRow(slug, data) {
  await ensureWorksTables()
  const id = await inTransaction(async (conn) => {
    const [result] = await conn.query('INSERT INTO public_works SET ?', [{ ...toRow(data), slug }])
    await saveLinks(conn, result.insertId, data)
    return result.insertId
  })
  return findWorkById(id)
}

/** El enlace (slug) no cambia aunque cambie el título: puede estar compartido. */
export async function updateWorkRow(id, data) {
  await inTransaction(async (conn) => {
    await conn.query('UPDATE public_works SET ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [toRow(data), id])
    await saveLinks(conn, id, data)
  })
  return findWorkById(id)
}

export async function setWorkVisible(id, visible) {
  await pool.query('UPDATE public_works SET is_visible = ? WHERE id = ?', [visible, id])
  return findWorkById(id)
}

export async function deleteWorkRow(id) {
  await ensureWorksTables()
  const [result] = await pool.query('DELETE FROM public_works WHERE id = ?', [id])
  return result.affectedRows > 0
}

/** El avance de la obra es siempre el del parte más nuevo que tenga porcentaje. */
async function afterUpdates(conn, workId, status) {
  const [[last]] = await conn.query(
    `SELECT progress FROM public_work_updates WHERE work_id = ? AND progress IS NOT NULL
     ORDER BY occurred_at DESC, id DESC LIMIT 1`,
    [workId],
  )
  await conn.query('UPDATE public_works SET progress = ?, status = COALESCE(?, status), updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [
    last?.progress ?? null,
    status || null,
    workId,
  ])
}

/** Agrega un parte de avance o corrige uno (con `updateId`). */
export async function saveWorkUpdate(workId, updateId, data) {
  const found = await inTransaction(async (conn) => {
    const row = {
      occurred_at: data.occurredAt,
      progress: data.progress,
      note: data.note || null,
      photos_json: JSON.stringify(data.photos),
    }
    if (updateId) {
      const [result] = await conn.query('UPDATE public_work_updates SET ? WHERE id = ? AND work_id = ?', [row, updateId, workId])
      if (!result.affectedRows) return false
    } else {
      await conn.query('INSERT INTO public_work_updates SET ?', [{ ...row, work_id: workId }])
    }
    await afterUpdates(conn, workId, data.status)
    return true
  })
  return found ? findWorkById(workId) : null
}

export async function deleteWorkUpdate(workId, updateId) {
  const found = await inTransaction(async (conn) => {
    const [result] = await conn.query('DELETE FROM public_work_updates WHERE id = ? AND work_id = ?', [updateId, workId])
    if (result.affectedRows) await afterUpdates(conn, workId)
    return result.affectedRows > 0
  })
  return found ? findWorkById(workId) : null
}
