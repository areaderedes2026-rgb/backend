import {
  getNeighborhoodsContentRow,
  upsertNeighborhoodsContentRow,
} from '../models/neighborhoods.model.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'

function cleanText(value, maxLen = 0) {
  const out = String(value || '').trim()
  if (!maxLen) return out
  return out.slice(0, maxLen)
}

function cleanNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function cleanBool(value, fallback = false) {
  if (typeof value === 'boolean') return value
  if (value === 0 || value === '0' || value === 'false') return false
  if (value === 1 || value === '1' || value === 'true') return true
  return fallback
}

function slugify(value) {
  return cleanText(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

function mapDays(raw) {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.filter((d) => /^[0-6]$/.test(String(d))).map(Number))]
}

function sanitizeNeighborhood(raw, index) {
  const name = cleanText(raw?.name, 80)
  if (!name) return null
  const slug = slugify(raw?.slug || name) || `barrio-${index + 1}`
  return {
    id: cleanText(raw?.id, 60) || slug,
    slug,
    name,
    lat: cleanNumber(raw?.lat, 0),
    lng: cleanNumber(raw?.lng, 0),
    featured: cleanBool(raw?.featured, false),
    sortOrder: Math.max(0, Math.round(cleanNumber(raw?.sortOrder, index * 10))),
    waste: {
      days: mapDays(raw?.waste?.days),
      time: cleanText(raw?.waste?.time, 40),
      note: cleanText(raw?.waste?.note, 160),
    },
    alerts: (Array.isArray(raw?.alerts) ? raw.alerts : [])
      .map((item, idx) => {
        const title = cleanText(item?.title, 140)
        if (!title) return null
        return {
          id: cleanText(item?.id, 60) || `aviso-${idx + 1}`,
          title,
          detail: cleanText(item?.detail, 220),
          startAt: cleanText(item?.startAt, 40),
          endAt: cleanText(item?.endAt, 40),
        }
      })
      .filter(Boolean)
      .slice(0, 20),
    info: (Array.isArray(raw?.info) ? raw.info : [])
      .map((item, idx) => {
        const title = cleanText(item?.title, 100)
        if (!title) return null
        return {
          id: cleanText(item?.id, 60) || `info-${idx + 1}`,
          icon: cleanText(item?.icon, 30) || 'info',
          title,
          detail: cleanText(item?.detail, 300),
          link: cleanText(item?.link, 300),
        }
      })
      .filter(Boolean)
      .slice(0, 12),
  }
}

function sanitizeWork(raw, index) {
  const title = cleanText(raw?.title, 140)
  if (!title) return null
  const status = cleanText(raw?.status, 30) || 'en_obra'
  return {
    id: cleanText(raw?.id, 60) || `obra-${index + 1}`,
    title,
    summary: cleanText(raw?.summary, 220),
    neighborhoodIds: Array.isArray(raw?.neighborhoodIds)
      ? raw.neighborhoodIds.map((id) => cleanText(id, 60)).filter(Boolean)
      : [],
    progress: Math.min(100, Math.max(0, Math.round(cleanNumber(raw?.progress, 0)))),
    status: ['en_obra', 'planificada', 'finalizada'].includes(status) ? status : 'en_obra',
    startDate: cleanText(raw?.startDate, 40),
    endDate: cleanText(raw?.endDate, 40),
    imageUrl: cleanText(raw?.imageUrl, 2048),
  }
}

function sanitizePayload(payload) {
  return {
    neighborhoods: withUniqueIds(
      payload.neighborhoods
        .map((item, idx) => sanitizeNeighborhood(item, idx))
        .filter(Boolean)
        .slice(0, 80),
    ),
    works: (Array.isArray(payload?.works) ? payload.works : [])
      .map((item, idx) => sanitizeWork(item, idx))
      .filter(Boolean)
      .slice(0, 80),
    healthHours: (Array.isArray(payload?.healthHours) ? payload.healthHours : [])
      .map((item) => {
        const pointId = cleanText(item?.pointId, 60)
        if (!pointId) return null
        return {
          pointId,
          open: cleanText(item?.open, 8),
          close: cleanText(item?.close, 8),
          days: mapDays(item?.days),
        }
      })
      .filter(Boolean)
      .slice(0, 40),
  }
}

/** Las fechas de los avisos se cargan en hora de Trancas, sin zona. */
const alertTime = (value) =>
  new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00-03:00` : value).getTime()

function assertValid(payload) {
  if (!Array.isArray(payload?.neighborhoods)) throw new AppError('Falta la lista de barrios.', 400)
  const seen = new Set()
  for (const raw of payload.neighborhoods) {
    const name = cleanText(raw?.name, 80)
    if (!name) throw new AppError('Todos los barrios necesitan un nombre.', 400)
    const key = slugify(name)
    if (seen.has(key)) throw new AppError(`Ya hay un barrio llamado «${name}».`, 400)
    seen.add(key)
    const lat = Number(raw.lat)
    const lng = Number(raw.lng)
    if (!lat || !lng || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new AppError(`Marcá en el mapa dónde queda «${name}».`, 400)
    }
    for (const alert of Array.isArray(raw.alerts) ? raw.alerts : []) {
      if (!alert?.startAt || !alert?.endAt) continue
      if (alertTime(alert.endAt) < alertTime(alert.startAt)) {
        throw new AppError(`El aviso «${cleanText(alert.title, 140)}» termina antes de empezar.`, 400)
      }
    }
  }
}

/** Cada barrio conserva un identificador único: obras y reportes lo usan para vincularse. */
function withUniqueIds(list) {
  const used = new Set()
  return list.map((item) => {
    let id = item.id
    for (let n = 2; used.has(id); n += 1) id = `${item.id.slice(0, 56)}-${n}`
    used.add(id)
    return id === item.id ? item : { ...item, id, slug: id }
  })
}

export async function getNeighborhoodsContent() {
  return (await getNeighborhoodsContentRow()) || {}
}

export async function saveNeighborhoodsContent(payload) {
  assertValid(payload)
  const current = await getNeighborhoodsContentRow()
  assertOptimisticLock(
    payload?.expectedUpdatedAt,
    current?.updatedAt,
    'barrios del inicio',
    Boolean(payload?.forceOverwrite),
  )
  return upsertNeighborhoodsContentRow(sanitizePayload(payload))
}
