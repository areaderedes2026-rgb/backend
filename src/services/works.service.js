import {
  addWorkUpdate,
  createWorkRow,
  deleteWorkRow,
  findWorkById,
  findWorkBySlug,
  findWorkRowBySlug,
  listHomeWorks,
  listWorks,
  listWorksForNeighborhood,
  searchWorks,
  updateWorkRow,
  WORK_STATUSES,
  WORK_TYPES,
} from '../models/works.model.js'
import { slugify } from '../utils/slugify.js'
import { AppError } from '../utils/AppError.js'

function asBool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback
  return value === true || value === 1 || value === '1' || value === 'true'
}

function numOrNull(value) {
  if (value === undefined || value === null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function progressOrNull(value) {
  const n = numOrNull(value)
  if (n == null) return null
  return Math.max(0, Math.min(100, Math.round(n)))
}

async function uniqueSlug(base, excludeId = null) {
  let slug = slugify(base) || 'obra'
  let n = 0
  while (true) {
    const existing = await findWorkRowBySlug(slug)
    if (!existing || (excludeId != null && Number(existing.id) === Number(excludeId))) return slug
    n += 1
    slug = `${slugify(base)}-${n}`
  }
}

function parseWorkPayload(payload, { partial = false } = {}) {
  const data = {}
  if (!partial || payload.title !== undefined) {
    const title = String(payload.title || '').trim()
    if (!title) throw new AppError('El título es obligatorio.', 400)
    data.title = title.slice(0, 220)
  }
  if (payload.slug !== undefined || data.title) {
    data.slugSource = payload.slug ? String(payload.slug).trim() : data.title
  }
  if (payload.description !== undefined) data.description = String(payload.description || '').trim()
  if (payload.status !== undefined) {
    if (!WORK_STATUSES.includes(payload.status)) throw new AppError('Estado inválido.', 400)
    data.status = payload.status
  }
  if (payload.progress !== undefined) data.progress = progressOrNull(payload.progress)
  if (payload.startDate !== undefined) data.startDate = payload.startDate || null
  if (payload.endDate !== undefined) data.endDate = payload.endDate || null
  if (payload.lat !== undefined) data.lat = numOrNull(payload.lat)
  if (payload.lng !== undefined) data.lng = numOrNull(payload.lng)
  if (payload.areaName !== undefined) {
    data.areaName = String(payload.areaName || '').trim() || 'Secretaría de Obras y Servicios Públicos'
  }
  if (payload.workType !== undefined) {
    if (!WORK_TYPES.includes(payload.workType)) throw new AppError('Tipo de obra inválido.', 400)
    data.workType = payload.workType
  }
  if (payload.imageUrl !== undefined) data.imageUrl = payload.imageUrl || null
  if (payload.galleryUrls !== undefined) {
    data.galleryUrls = Array.isArray(payload.galleryUrls) ? payload.galleryUrls.slice(0, 20) : []
  }
  if (payload.budget !== undefined) data.budget = String(payload.budget || '').trim()
  if (payload.fundingSource !== undefined) data.fundingSource = String(payload.fundingSource || '').trim()
  if (payload.locationLabel !== undefined) data.locationLabel = String(payload.locationLabel || '').trim()
  if (payload.isFeatured !== undefined) data.isFeatured = asBool(payload.isFeatured)
  if (payload.isVisible !== undefined) data.isVisible = asBool(payload.isVisible)
  if (payload.sortOrder !== undefined) data.sortOrder = Number(payload.sortOrder) || 0
  if (payload.neighborhoodIds !== undefined) {
    data.neighborhoodIds = Array.isArray(payload.neighborhoodIds) ? payload.neighborhoodIds : []
  }
  if (payload.newsIds !== undefined) {
    data.newsIds = Array.isArray(payload.newsIds) ? payload.newsIds : []
  }
  return data
}

export async function getPublicWorks() {
  return listWorks({ includeHidden: false })
}

export async function getHomeWorks() {
  return listHomeWorks()
}

export async function getPublicWork(slug) {
  const work = await findWorkBySlug(slug)
  if (!work || !work.isVisible) throw new AppError('Obra no encontrada.', 404)
  return work
}

export async function getAdminWorks() {
  return listWorks({ includeHidden: true })
}

export async function getAdminWork(id) {
  const work = await findWorkById(Number(id))
  if (!work) throw new AppError('Obra no encontrada.', 404)
  return work
}

export async function createWork(payload) {
  const data = parseWorkPayload(payload)
  data.slug = await uniqueSlug(data.slugSource || data.title)
  if (data.status == null) data.status = 'planificada'
  if (data.workType == null) data.workType = 'otra'
  if (data.areaName == null) data.areaName = 'Secretaría de Obras y Servicios Públicos'
  if (data.isVisible == null) data.isVisible = false
  return createWorkRow(data)
}

export async function updateWork(id, payload) {
  const existing = await findWorkById(Number(id))
  if (!existing) throw new AppError('Obra no encontrada.', 404)
  const data = parseWorkPayload(payload, { partial: true })
  if (data.slugSource) data.slug = await uniqueSlug(data.slugSource, existing.id)
  return updateWorkRow(existing.id, data)
}

export async function removeWork(id) {
  const ok = await deleteWorkRow(Number(id))
  if (!ok) throw new AppError('Obra no encontrada.', 404)
}

export async function createWorkProgress(id, payload) {
  const existing = await findWorkById(Number(id))
  if (!existing) throw new AppError('Obra no encontrada.', 404)
  const progress = progressOrNull(payload.progress)
  const occurredAt = payload.occurredAt || new Date().toISOString().slice(0, 10)
  const note = String(payload.note || '').trim().slice(0, 280)
  const photos = Array.isArray(payload.photos) ? payload.photos.slice(0, 8) : []
  const { work } = await addWorkUpdate(existing.id, { occurredAt, progress, note, photos })
  return work
}

export async function getWorksForNeighborhood(neighborhoodId) {
  return listWorksForNeighborhood(neighborhoodId)
}

export async function searchPublicWorks(raw) {
  return searchWorks(raw)
}
