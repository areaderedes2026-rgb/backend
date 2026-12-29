import {
  DEFAULT_AREA,
  WORK_STATUSES,
  WORK_TYPES,
  createWorkRow,
  deleteWorkRow,
  deleteWorkUpdate,
  findWorkById,
  findWorkBySlug,
  isWorkSlugTaken,
  listWorks,
  listWorksForNeighborhood,
  saveWorkUpdate,
  setWorkVisible,
  updateWorkRow,
} from '../models/works.model.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { slugify } from '../utils/slugify.js'

const HOME_WORKS = 3
const MAX_GALLERY = 20
const MAX_UPDATE_PHOTOS = 8
const MAX_NEWS = 6
/** Rutas de la API que un enlace no puede usar. */
const RESERVED_SLUGS = ['home', 'admin']

const text = (value) => String(value ?? '').trim()
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })

function limited(value, max, label) {
  const out = text(value)
  if (out.length > max) throw new AppError(`${label}: hasta ${max} caracteres.`, 400)
  return out
}

function day(value, label) {
  const out = text(value).slice(0, 10)
  if (!out) return null
  const date = new Date(`${out}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== out) {
    throw new AppError(`${label}: la fecha no es válida.`, 400)
  }
  return out
}

function photo(value) {
  const out = limited(value, 2048, 'La foto')
  if (out && !/^https?:\/\//i.test(out)) throw new AppError('La foto no es válida.', 400)
  return out
}

function photos(value, max) {
  const list = (Array.isArray(value) ? value : []).map(photo).filter(Boolean)
  if (list.length > max) throw new AppError(`Se pueden cargar hasta ${max} fotos.`, 400)
  return [...new Set(list)]
}

/** La ubicación es opcional, pero va completa: latitud y longitud. */
function spot(payload) {
  const [lat, lng] = [payload.lat, payload.lng].map((n) => (n === '' || n == null ? null : Number(n)))
  if (lat === null && lng === null) return { lat: null, lng: null }
  if (!lat || !lng || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    throw new AppError('Marcá de nuevo la ubicación en el mapa.', 400)
  }
  return { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) }
}

function readWork(payload) {
  const title = limited(payload?.title, 220, 'El título')
  if (!title) throw new AppError('Falta el título de la obra.', 400)
  if (!WORK_STATUSES.includes(payload.status)) throw new AppError('Elegí en qué etapa está la obra.', 400)
  if (!WORK_TYPES.includes(payload.workType)) throw new AppError('Elegí el tipo de obra.', 400)
  const startDate = day(payload.startDate, 'Inicio')
  const endDate = day(payload.endDate, 'Fin')
  if (startDate && endDate && endDate < startDate) throw new AppError('La obra no puede terminar antes de empezar.', 400)
  const neighborhoodIds = (Array.isArray(payload.neighborhoodIds) ? payload.neighborhoodIds : []).map(text)
  const newsIds = (Array.isArray(payload.newsIds) ? payload.newsIds : []).map(Number)
  return {
    title,
    status: payload.status,
    workType: payload.workType,
    description: limited(payload.description, 6000, 'La descripción'),
    startDate,
    endDate,
    ...spot(payload),
    areaName: limited(payload.areaName, 180, 'El área') || DEFAULT_AREA,
    imageUrl: photo(payload.imageUrl),
    galleryUrls: photos(payload.galleryUrls, MAX_GALLERY),
    budget: limited(payload.budget, 120, 'El presupuesto'),
    fundingSource: limited(payload.fundingSource, 220, 'El financiamiento'),
    locationLabel: limited(payload.locationLabel, 180, 'El lugar'),
    isFeatured: payload.isFeatured === true,
    isVisible: payload.isVisible === true,
    neighborhoodIds: [...new Set(neighborhoodIds)].filter((id) => id && id.length <= 80),
    newsIds: [...new Set(newsIds)].filter((id) => Number.isInteger(id) && id > 0).slice(0, MAX_NEWS),
  }
}

function readUpdate(payload) {
  const occurredAt = day(payload?.occurredAt, 'Fecha') || today()
  if (occurredAt > today()) throw new AppError('La fecha del avance no puede ser futura.', 400)
  const raw = payload?.progress
  const progress = raw === '' || raw == null ? null : Number(raw)
  if (progress !== null && (!Number.isInteger(progress) || progress < 0 || progress > 100)) {
    throw new AppError('El porcentaje va de 0 a 100, sin decimales.', 400)
  }
  const note = limited(payload?.note, 280, 'El detalle')
  const images = photos(payload?.photos, MAX_UPDATE_PHOTOS)
  if (progress === null && !note && !images.length) {
    throw new AppError('Cargá un porcentaje, un detalle o una foto.', 400)
  }
  const status = text(payload?.status)
  if (status && !WORK_STATUSES.includes(status)) throw new AppError('Elegí en qué etapa está la obra.', 400)
  return { occurredAt, progress, note, photos: images, status }
}

export const getPublicWorks = () => listWorks()

export const getHomeWorks = () => listWorks({ limit: HOME_WORKS })

export const getWorksForNeighborhood = (id) => listWorksForNeighborhood(id)

export const getAdminWorks = () => listWorks({ includeHidden: true })

export async function getPublicWork(slug) {
  const work = await findWorkBySlug(slug)
  if (!work?.isVisible) throw new AppError('Obra no encontrada.', 404)
  return work
}

export async function getAdminWork(id) {
  const work = await findWorkById(Number(id))
  if (!work) throw new AppError('Esa obra ya no existe.', 404)
  return work
}

export async function createWork(payload) {
  const data = readWork(payload)
  const base = slugify(data.title)
  let slug = base
  for (let n = 2; RESERVED_SLUGS.includes(slug) || (await isWorkSlugTaken(slug)); n += 1) slug = `${base}-${n}`
  return createWorkRow(slug, data)
}

export async function updateWork(id, payload) {
  const existing = await getAdminWork(id)
  assertOptimisticLock(payload?.expectedUpdatedAt, existing.updatedAt, 'registro', payload?.forceOverwrite === true)
  return updateWorkRow(existing.id, readWork(payload))
}

export async function showWork(id, visible) {
  const existing = await getAdminWork(id)
  return setWorkVisible(existing.id, visible === true)
}

export async function removeWork(id) {
  if (!(await deleteWorkRow(Number(id)))) throw new AppError('Esa obra ya no existe.', 404)
}

export async function saveProgress(id, updateId, payload) {
  const existing = await getAdminWork(id)
  const work = await saveWorkUpdate(existing.id, updateId ? Number(updateId) : null, readUpdate(payload))
  if (!work) throw new AppError('Ese avance ya no existe.', 404)
  return work
}

export async function removeProgress(id, updateId) {
  const work = await deleteWorkUpdate(Number(id), Number(updateId))
  if (!work) throw new AppError('Ese avance ya no existe.', 404)
  return work
}
