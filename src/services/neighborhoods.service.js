import {
  getNeighborhoodsContentRow,
  upsertNeighborhoodsContentRow,
} from '../models/neighborhoods.model.js'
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
  return [...new Set(raw.map((d) => Number(d)).filter((d) => d >= 0 && d <= 6))]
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
    neighborhoods: (Array.isArray(payload?.neighborhoods) ? payload.neighborhoods : [])
      .map((item, idx) => sanitizeNeighborhood(item, idx))
      .filter(Boolean)
      .slice(0, 80),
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

export async function getNeighborhoodsContent() {
  return getNeighborhoodsContentRow() || {}
}

export async function saveNeighborhoodsContent(payload) {
  const current = await getNeighborhoodsContentRow()
  assertOptimisticLock(
    payload?.expectedUpdatedAt,
    current?.updatedAt,
    'barrios del inicio',
    Boolean(payload?.forceOverwrite),
  )
  return upsertNeighborhoodsContentRow(sanitizePayload(payload))
}
