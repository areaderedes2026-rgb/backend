import {
  listAreas,
  findAreaBySlug,
  findAreaById,
  findAreaByTitle,
  createAreaRow,
  updateAreaRow,
  deleteAreaRow,
  listAreaContents,
  saveAreaOrder,
} from '../models/area.model.js'
import { deleteAreaProfileBySlug } from '../models/areaProfile.model.js'
import { slugify } from '../utils/slugify.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'

function mapAreaRow(row) {
  if (!row) return null
  return {
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    description: row.description,
    coverImage: row.cover_image_url || '',
    iconKey: row.icon_key || '',
    sortOrder: Number(row.sort_order) || 0,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function ensureUniqueAreaSlug(base, excludeId = null) {
  let slug = base || 'area'
  let n = 0
  while (true) {
    const existing = await findAreaBySlug(slug, { includeInactive: true })
    if (!existing || (excludeId != null && Number(existing.id) === Number(excludeId))) {
      return slug
    }
    n += 1
    slug = `${base}-${n}`
  }
}

function sanitizeUrl(value) {
  const v = String(value || '').trim()
  if (!v) return ''
  if (v.startsWith('http://') || v.startsWith('https://')) return v.slice(0, 2048)
  throw new AppError('La URL de portada debe iniciar con http:// o https://', 400)
}

const cleanIconKey = (value) => (/^[a-zA-Z0-9]{1,40}$/.test(String(value || '')) ? String(value) : '')

function readJson(value, empty) {
  if (value == null) return empty
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) ?? empty
  } catch {
    return empty
  }
}

const names = (items, key) => (Array.isArray(items) ? items : []).map((item) => ({ id: String(item?.id || ''), name: String(item?.[key] || '').trim() })).filter((item) => item.name)

/** Ficha de muestra que quedó guardada en algún área: no es un servicio. */
const SAMPLE_SERVICE = /^\s*Próximamente publicaremos el detalle/

export async function getAreaTopics() {
  const { profiles, offices } = await listAreaContents()
  const topics = new Map()
  const of = (slug) => {
    if (!topics.has(slug)) topics.set(slug, { slug, services: [], procedures: [], schools: [], offices: [] })
    return topics.get(slug)
  }
  for (const row of profiles) {
    const procedures = readJson(row.tramites_json, {})
    Object.assign(of(row.slug), {
      services: names(readJson(row.services_json, []).filter((item) => !SAMPLE_SERVICE.test(item?.description)), 'title'),
      procedures: procedures.enabled ? names(procedures.items, 'name') : [],
      schools: names(readJson(row.schools_json, {}).items, 'name'),
    })
  }
  for (const row of offices) of(row.area_slug).offices.push({ id: row.office_slug, name: row.name })
  return [...topics.values()]
}

export async function sortAreas(ids) {
  const known = new Set((await listAreas({ includeInactive: true })).map((row) => Number(row.id)))
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number))].filter((id) => known.has(id))
  if (!list.length) throw new AppError('Falta el orden de las áreas.', 400)
  await saveAreaOrder(list)
}

export async function getPublicAreasList() {
  const rows = await listAreas()
  return rows.map(mapAreaRow)
}

export async function getAreaPublicBySlug(slug) {
  const row = await findAreaBySlug(String(slug || '').trim(), { includeInactive: false })
  if (!row) throw new AppError('Área no encontrada.', 404)
  return mapAreaRow(row)
}

export async function getAreasAdminList() {
  const rows = await listAreas({ includeInactive: true })
  return rows.map(mapAreaRow)
}

export async function createAreaRecord(payload) {
  const title = String(payload?.title || '').trim()
  const description = String(payload?.description || '').trim()
  if (!title) throw new AppError('El título del área es obligatorio.', 400)
  if (!description) throw new AppError('La descripción del área es obligatoria.', 400)
  if (title.length > 160) throw new AppError('El título es demasiado largo.', 400)

  const titleInUse = await findAreaByTitle(title)
  if (titleInUse) throw new AppError('Ya existe un área con ese título.', 409)

  const rawSlug = payload?.slug ? String(payload.slug).trim() : slugify(title)
  const slug = await ensureUniqueAreaSlug(slugify(rawSlug || title))
  const coverImageUrl = sanitizeUrl(payload?.coverImage)
  const sortOrderNum = Number(payload?.sortOrder)
  const sortOrder = Number.isFinite(sortOrderNum) ? Math.max(0, sortOrderNum) : 0

  const row = await createAreaRow({
    slug,
    title,
    description,
    coverImageUrl,
    iconKey: cleanIconKey(payload?.iconKey),
    sortOrder,
    isActive: payload?.isActive !== false,
  })
  return mapAreaRow(row)
}

export async function updateAreaRecord(id, payload) {
  const existing = await findAreaById(Number(id))
  if (!existing) throw new AppError('Área no encontrada.', 404)
  assertOptimisticLock(
    payload?.expectedUpdatedAt,
    existing.updated_at,
    'área',
    Boolean(payload?.forceOverwrite),
  )

  const data = {}

  if (payload?.title !== undefined) {
    const title = String(payload.title || '').trim()
    if (!title) throw new AppError('El título no puede estar vacío.', 400)
    if (title.length > 160) throw new AppError('El título es demasiado largo.', 400)
    const titleInUse = await findAreaByTitle(title)
    if (titleInUse && Number(titleInUse.id) !== Number(existing.id)) {
      throw new AppError('Ya existe un área con ese título.', 409)
    }
    data.title = title
  }

  if (payload?.description !== undefined) {
    const description = String(payload.description || '').trim()
    if (!description) throw new AppError('La descripción no puede estar vacía.', 400)
    data.description = description
  }

  if (payload?.slug !== undefined) {
    const raw = String(payload.slug || '').trim()
    if (!raw) throw new AppError('El slug no puede estar vacío.', 400)
    data.slug = await ensureUniqueAreaSlug(slugify(raw), existing.id)
  }

  if (payload?.coverImage !== undefined) {
    data.coverImageUrl = sanitizeUrl(payload.coverImage)
  }

  if (payload?.iconKey !== undefined) {
    data.iconKey = cleanIconKey(payload.iconKey)
  }

  if (payload?.sortOrder !== undefined) {
    const n = Number(payload.sortOrder)
    if (!Number.isFinite(n)) throw new AppError('Orden inválido.', 400)
    data.sortOrder = Math.max(0, n)
  }

  if (payload?.isActive !== undefined) {
    data.isActive = Boolean(payload.isActive)
  }

  const row = await updateAreaRow(Number(id), data)
  return mapAreaRow(row)
}

export async function removeAreaRecord(id) {
  const existing = await findAreaById(Number(id))
  if (!existing) throw new AppError('Área no encontrada.', 404)
  await deleteAreaProfileBySlug(existing.slug)
  const ok = await deleteAreaRow(Number(id))
  if (!ok) throw new AppError('Área no encontrada.', 404)
}
