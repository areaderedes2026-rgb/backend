import {
  createEventRow,
  deleteEventRow,
  findEventByIdRow,
  findEventBySlugRow,
  listEventCategories,
  listEventsRows,
  updateEventRow,
  upsertEventCategory,
} from '../models/event.model.js'
import { AppError } from '../utils/AppError.js'
import { slugify } from '../utils/slugify.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { eventDays, isPublicEventStillVisible } from '../utils/publicEventVisibility.js'
import { buildCalendarIcs } from '../utils/ics.js'

function cleanText(value, maxLen = 0) {
  const out = String(value || '').trim()
  if (!maxLen) return out
  return out.slice(0, maxLen)
}

function cleanUrl(value, maxLen = 2048) {
  const out = cleanText(value, maxLen)
  if (!out) return ''
  if (out.startsWith('http://') || out.startsWith('https://') || out.startsWith('/')) return out
  return ''
}

function parseDate(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

async function ensureUniqueSlug(baseSlug, excludeId = null) {
  let candidate = baseSlug
  let n = 1
  while (true) {
    const found = await findEventBySlugRow(candidate)
    if (!found || Number(found.id) === Number(excludeId)) return candidate
    candidate = `${baseSlug}-${n}`
    n += 1
  }
}

function sanitizePayload(payload) {
  const title = cleanText(payload?.title, 180)
  const place = cleanText(payload?.place, 180)
  const summary = cleanText(payload?.summary, 4000)
  const flyerUrl = cleanUrl(payload?.flyerUrl, 2048)
  const sortOrder = Math.max(0, Math.round(Number(payload?.sortOrder) || 0))
  const isActive = payload?.isActive !== false
  const eventDate = parseDate(payload?.eventDate)
  const endsAt = parseDate(payload?.endsAt)
  const hasTime = payload?.hasTime !== false

  if (!title) throw new AppError('El título del evento es obligatorio.', 400)
  if (!place) throw new AppError('El lugar del evento es obligatorio.', 400)
  if (!flyerUrl) throw new AppError('La imagen/flyer es obligatoria.', 400)
  if (!eventDate) throw new AppError('La fecha del evento es inválida.', 400)
  if (endsAt && endsAt < eventDate) {
    throw new AppError('El evento no puede terminar antes de empezar.', 400)
  }

  return {
    title,
    place,
    summary,
    flyerUrl,
    sortOrder,
    isActive,
    eventDate,
    endsAt,
    hasTime,
    categorySlug: cleanText(payload?.categorySlug, 80) || 'cultura',
    mapPlaceSlug: cleanText(payload?.mapPlaceSlug, 160),
    isFeatured: payload?.isFeatured === true,
    ticketType: payload?.ticketType === 'paid' ? 'paid' : 'free',
    ticketUrl: cleanUrl(payload?.ticketUrl),
    externalUrl: cleanUrl(payload?.externalUrl),
    slug: cleanText(payload?.slug, 220),
  }
}

export async function listPublicEvents() {
  const rows = await listEventsRows({ onlyActive: true })
  const now = Date.now()
  return rows.filter((row) => isPublicEventStillVisible(row, now))
}

function fold(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/** Eventos que ya pasaron, del más reciente al más viejo. */
export async function listPastEvents({ q = '', cat = '', day = '', offset = 0, limit = 8 } = {}) {
  const now = Date.now()
  const words = fold(q).split(/\s+/).filter(Boolean)
  const rows = (await listEventsRows({ onlyActive: true }))
    .filter((row) => {
      if (isPublicEventStillVisible(row, now)) return false
      if (cat && row.categorySlug !== cat) return false
      if (day) {
        const { from, to } = eventDays(row)
        if (day < from || day > to) return false
      }
      const text = fold(`${row.title} ${row.place} ${row.summary} ${row.categoryName || ''}`)
      return words.every((word) => text.includes(word))
    })
    .sort((a, b) => new Date(b.eventDate) - new Date(a.eventDate))
  return { items: rows.slice(offset, offset + limit), total: rows.length }
}

/** Lo mínimo para marcar los días en el calendario, incluidos los pasados. */
export async function listEventDays() {
  const rows = await listEventsRows({ onlyActive: true })
  return rows
    .map((row) => ({ id: row.id, ...eventDays(row), categorySlug: row.categorySlug }))
    .filter((row) => row.from)
}

export async function listAdminEvents() {
  return listEventsRows({ onlyActive: false })
}

export async function getPublicEventBySlug(slug) {
  const item = await findEventBySlugRow(String(slug || '').trim())
  if (!item || !item.isActive) throw new AppError('Evento no encontrado.', 404)
  return item
}

export async function createEvent(payload) {
  const data = sanitizePayload(payload)
  const baseSlug = data.slug || slugify(data.title)
  data.slug = await ensureUniqueSlug(baseSlug)
  return createEventRow(data)
}

export async function updateEvent(id, payload) {
  const existing = await findEventByIdRow(Number(id))
  if (!existing) throw new AppError('Evento no encontrado.', 404)
  assertOptimisticLock(
    payload?.expectedUpdatedAt,
    existing.updatedAt,
    'evento',
    Boolean(payload?.forceOverwrite),
  )
  const data = sanitizePayload(payload)
  // La dirección no cambia al editar: los enlaces ya compartidos tienen que seguir andando.
  data.slug = data.slug ? await ensureUniqueSlug(data.slug, Number(id)) : existing.slug
  return updateEventRow(Number(id), data)
}

export async function removeEvent(id) {
  const ok = await deleteEventRow(Number(id))
  if (!ok) throw new AppError('Evento no encontrado.', 404)
}

export async function getEventCategories() {
  return listEventCategories()
}

export async function saveEventCategory(payload) {
  const item = await upsertEventCategory(payload)
  if (!item) throw new AppError('La categoría es inválida.', 400)
  return item
}

export async function getPublicCalendarIcs(origin = '') {
  const items = await listPublicEvents()
  return buildCalendarIcs(
    items.map((e) => ({
      ...e,
      url: origin ? `${origin}/agenda/${encodeURIComponent(e.slug)}` : '',
    })),
  )
}
