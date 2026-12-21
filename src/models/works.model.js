import { pool } from '../config/db.js'

const STATUSES = ['planificada', 'en_ejecucion', 'pausada', 'por_inaugurar', 'finalizada']
const TYPES = [
  'pavimentacion',
  'iluminacion',
  'edificio',
  'espacio_verde',
  'deporte',
  'agua_cloacas',
  'otra',
]

export { STATUSES as WORK_STATUSES, TYPES as WORK_TYPES }

function parseJson(value, fallback) {
  if (value == null) return fallback
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

export async function ensureWorksTables() {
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
}

export async function seedDraftWorks() {
  await ensureWorksTables()
  const drafts = [
    {
      title: 'Pavimentación barrio Alto El Milagro',
      slug: 'pavimentacion-barrio-alto-el-milagro',
      description:
        'Obra de pavimentación en el barrio Alto El Milagro, relevada a partir de las noticias municipales publicadas. El porcentaje de avance se cargará cuando haya un parte oficial.',
      status: 'en_ejecucion',
      workType: 'pavimentacion',
      locationLabel: 'Alto El Milagro',
      neighborhoodIds: ['alto-el-milagro'],
      isFeatured: 1,
    },
    {
      title: 'Tinglado y Cancha de Pádel del Complejo Deportivo',
      slug: 'tinglado-y-cancha-de-padel-complejo-deportivo',
      description:
        'Construcción del tinglado y la cancha de pádel en el Complejo Deportivo. Cargada como borrador desde las noticias existentes, sin porcentaje estimado.',
      status: 'por_inaugurar',
      workType: 'deporte',
      locationLabel: 'Complejo Deportivo',
      neighborhoodIds: ['centro'],
      isFeatured: 1,
    },
  ]
  for (const item of drafts) {
    const [existing] = await pool.query(`SELECT id FROM public_works WHERE slug = ? LIMIT 1`, [
      item.slug,
    ])
    if (existing.length) {
      await pool.query(
        `UPDATE public_works SET is_visible = 1, is_featured = 1 WHERE slug = ?`,
        [item.slug],
      )
      continue
    }
    const [result] = await pool.query(
      `INSERT INTO public_works
        (title, slug, description, status, progress, area_name, work_type, location_label, is_featured, is_visible)
       VALUES (?, ?, ?, ?, NULL, 'Secretaría de Obras y Servicios Públicos', ?, ?, ?, 1)`,
      [item.title, item.slug, item.description, item.status, item.workType, item.locationLabel, item.isFeatured],
    )
    for (const hood of item.neighborhoodIds) {
      await pool.query(
        `INSERT INTO public_work_neighborhoods (work_id, neighborhood_id) VALUES (?, ?)`,
        [result.insertId, hood],
      )
    }
  }
}

async function neighborhoodIdsFor(workId) {
  const [rows] = await pool.query(
    `SELECT neighborhood_id FROM public_work_neighborhoods WHERE work_id = ?`,
    [workId],
  )
  return rows.map((r) => r.neighborhood_id)
}

async function newsIdsFor(workId) {
  const [rows] = await pool.query(`SELECT news_id FROM public_work_news WHERE work_id = ?`, [workId])
  return rows.map((r) => Number(r.news_id))
}

async function updatesFor(workId) {
  const [rows] = await pool.query(
    `SELECT * FROM public_work_updates WHERE work_id = ? ORDER BY occurred_at DESC, id DESC`,
    [workId],
  )
  return rows.map((r) => ({
    id: String(r.id),
    occurredAt: r.occurred_at ? new Date(r.occurred_at).toISOString().slice(0, 10) : null,
    progress: r.progress == null ? null : Number(r.progress),
    note: r.note || '',
    photos: parseJson(r.photos_json, []),
  }))
}

export function mapWorkRow(row, extra = {}) {
  if (!row) return null
  const progress = row.progress == null ? null : Number(row.progress)
  return {
    id: String(row.id),
    title: row.title,
    slug: row.slug,
    description: row.description || '',
    status: row.status,
    progress: Number.isFinite(progress) ? progress : null,
    startDate: row.start_date ? new Date(row.start_date).toISOString().slice(0, 10) : null,
    endDate: row.end_date ? new Date(row.end_date).toISOString().slice(0, 10) : null,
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
    sortOrder: Number(row.sort_order) || 0,
    isVisible: Boolean(Number(row.is_visible)),
    neighborhoodIds: extra.neighborhoodIds || [],
    newsIds: extra.newsIds || [],
    updates: extra.updates || [],
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  }
}

async function hydrate(row) {
  if (!row) return null
  const [neighborhoodIds, newsIds, updates] = await Promise.all([
    neighborhoodIdsFor(row.id),
    newsIdsFor(row.id),
    updatesFor(row.id),
  ])
  return mapWorkRow(row, { neighborhoodIds, newsIds, updates })
}

export async function listWorks({ includeHidden = false } = {}) {
  await ensureWorksTables()
  const sql = includeHidden
    ? `SELECT * FROM public_works ORDER BY is_featured DESC, sort_order ASC, updated_at DESC`
    : `SELECT * FROM public_works WHERE is_visible = 1 ORDER BY is_featured DESC, sort_order ASC, updated_at DESC`
  const [rows] = await pool.query(sql)
  const out = []
  for (const row of rows) out.push(await hydrate(row))
  return out
}

export async function findWorkBySlug(slug) {
  await ensureWorksTables()
  const [rows] = await pool.query(`SELECT * FROM public_works WHERE slug = ? LIMIT 1`, [slug])
  return hydrate(rows[0])
}

export async function findWorkById(id) {
  await ensureWorksTables()
  const [rows] = await pool.query(`SELECT * FROM public_works WHERE id = ? LIMIT 1`, [id])
  return hydrate(rows[0])
}

export async function findWorkRowBySlug(slug) {
  const [rows] = await pool.query(`SELECT id FROM public_works WHERE slug = ? LIMIT 1`, [slug])
  return rows[0] ?? null
}

export async function createWorkRow(data) {
  await ensureWorksTables()
  const [result] = await pool.query(
    `INSERT INTO public_works
      (title, slug, description, status, progress, start_date, end_date, lat, lng, area_name,
       work_type, image_url, gallery_json, budget, funding_source, location_label,
       is_featured, sort_order, is_visible)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title,
      data.slug,
      data.description || '',
      STATUSES.includes(data.status) ? data.status : 'planificada',
      data.progress,
      data.startDate || null,
      data.endDate || null,
      data.lat,
      data.lng,
      data.areaName || 'Secretaría de Obras y Servicios Públicos',
      TYPES.includes(data.workType) ? data.workType : 'otra',
      data.imageUrl || null,
      JSON.stringify(data.galleryUrls || []),
      data.budget || null,
      data.fundingSource || null,
      data.locationLabel || null,
      data.isFeatured ? 1 : 0,
      data.sortOrder || 0,
      data.isVisible ? 1 : 0,
    ],
  )
  await replaceNeighborhoods(result.insertId, data.neighborhoodIds)
  await replaceNews(result.insertId, data.newsIds)
  return findWorkById(result.insertId)
}

export async function updateWorkRow(id, data) {
  const fields = []
  const values = []
  const map = {
    title: 'title',
    slug: 'slug',
    description: 'description',
    status: 'status',
    progress: 'progress',
    startDate: 'start_date',
    endDate: 'end_date',
    lat: 'lat',
    lng: 'lng',
    areaName: 'area_name',
    workType: 'work_type',
    imageUrl: 'image_url',
    budget: 'budget',
    fundingSource: 'funding_source',
    locationLabel: 'location_label',
    isFeatured: 'is_featured',
    sortOrder: 'sort_order',
    isVisible: 'is_visible',
  }
  for (const [key, col] of Object.entries(map)) {
    if (data[key] === undefined) continue
    if (key === 'isFeatured' || key === 'isVisible') {
      fields.push(`${col} = ?`)
      values.push(data[key] ? 1 : 0)
    } else {
      fields.push(`${col} = ?`)
      values.push(data[key] ?? null)
    }
  }
  if (data.galleryUrls !== undefined) {
    fields.push('gallery_json = ?')
    values.push(JSON.stringify(data.galleryUrls || []))
  }
  if (fields.length) {
    values.push(id)
    await pool.query(`UPDATE public_works SET ${fields.join(', ')} WHERE id = ?`, values)
  }
  if (data.neighborhoodIds !== undefined) await replaceNeighborhoods(id, data.neighborhoodIds)
  if (data.newsIds !== undefined) await replaceNews(id, data.newsIds)
  return findWorkById(id)
}

export async function deleteWorkRow(id) {
  const [result] = await pool.query(`DELETE FROM public_works WHERE id = ?`, [id])
  return result.affectedRows > 0
}

async function replaceNeighborhoods(workId, ids) {
  await pool.query(`DELETE FROM public_work_neighborhoods WHERE work_id = ?`, [workId])
  for (const nid of [...new Set(ids || [])].filter(Boolean)) {
    await pool.query(
      `INSERT INTO public_work_neighborhoods (work_id, neighborhood_id) VALUES (?, ?)`,
      [workId, String(nid).slice(0, 80)],
    )
  }
}

async function replaceNews(workId, ids) {
  await pool.query(`DELETE FROM public_work_news WHERE work_id = ?`, [workId])
  for (const nid of [...new Set((ids || []).map(Number).filter((n) => n > 0))]) {
    await pool.query(`INSERT INTO public_work_news (work_id, news_id) VALUES (?, ?)`, [workId, nid])
  }
}

export async function addWorkUpdate(workId, data) {
  const [result] = await pool.query(
    `INSERT INTO public_work_updates (work_id, occurred_at, progress, note, photos_json)
     VALUES (?, ?, ?, ?, ?)`,
    [
      workId,
      data.occurredAt,
      data.progress,
      data.note || '',
      JSON.stringify(data.photos || []),
    ],
  )
  if (data.progress != null) {
    await pool.query(`UPDATE public_works SET progress = ? WHERE id = ?`, [data.progress, workId])
  }
  const work = await findWorkById(workId)
  return { work, updateId: result.insertId }
}

export async function searchWorks(raw) {
  await ensureWorksTables()
  const like = `%${raw}%`
  const [rows] = await pool.query(
    `SELECT id, title, slug, status, location_label, description
     FROM public_works
     WHERE is_visible = 1
       AND (title LIKE ? OR description LIKE ? OR location_label LIKE ?)
     ORDER BY updated_at DESC
     LIMIT 8`,
    [like, like, like],
  )
  return rows
}

export async function listWorksForNeighborhood(neighborhoodId) {
  await ensureWorksTables()
  const [rows] = await pool.query(
    `SELECT w.* FROM public_works w
     INNER JOIN public_work_neighborhoods n ON n.work_id = w.id
     WHERE w.is_visible = 1 AND n.neighborhood_id = ?
     ORDER BY w.is_featured DESC, w.updated_at DESC`,
    [neighborhoodId],
  )
  const out = []
  for (const row of rows) out.push(await hydrate(row))
  return out
}

export async function listHomeWorks() {
  const all = await listWorks({ includeHidden: false })
  const featured = all.filter((w) => w.isFeatured)
  const rest = all.filter(
    (w) =>
      !w.isFeatured && (w.status === 'en_ejecucion' || w.status === 'por_inaugurar'),
  )
  const ordered = [...featured, ...rest]
  return ordered.slice(0, 3)
}
