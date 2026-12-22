import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createEvent,
  getEventCategories,
  getPublicCalendarIcs,
  getPublicEventBySlug,
  listAdminEvents,
  listEventDays,
  listPastEvents,
  listPublicEvents,
  removeEvent,
  saveEventCategory,
  updateEvent,
} from '../services/event.service.js'

export const listEventsCtrl = asyncHandler(async (_req, res) => {
  const items = await listPublicEvents()
  res.status(200).json({ ok: true, items })
})

export const listPastEventsCtrl = asyncHandler(async (req, res) => {
  const { q = '', cat = '', dia = '' } = req.query
  const result = await listPastEvents({
    q: String(q).slice(0, 120),
    cat: String(cat),
    day: String(dia),
    offset: Math.max(0, Math.floor(Number(req.query.offset)) || 0),
    limit: Math.min(48, Math.max(1, Math.floor(Number(req.query.limit)) || 8)),
  })
  res.status(200).json({ ok: true, ...result })
})

export const listEventDaysCtrl = asyncHandler(async (_req, res) => {
  res.status(200).json({ ok: true, items: await listEventDays() })
})

export const listEventsAdminCtrl = asyncHandler(async (_req, res) => {
  const items = await listAdminEvents()
  res.status(200).json({ ok: true, items })
})

export const listEventCategoriesCtrl = asyncHandler(async (_req, res) => {
  const items = await getEventCategories()
  res.status(200).json({ ok: true, items })
})

export const putEventCategoryCtrl = asyncHandler(async (req, res) => {
  const item = await saveEventCategory({ ...req.body, slug: req.params.slug })
  res.status(200).json({ ok: true, item })
})

export const getEventBySlugCtrl = asyncHandler(async (req, res) => {
  const item = await getPublicEventBySlug(req.params.slug)
  res.status(200).json({ ok: true, item })
})

export const calendarIcsCtrl = asyncHandler(async (_req, res) => {
  // El calendario enlaza al sitio, no a la dirección de la API.
  const site = process.env.PUBLIC_SITE_URL || process.env.SITE_URL || 'https://trancasciudad.com'
  const body = await getPublicCalendarIcs(site.replace(/\/$/, ''))
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Content-Disposition', 'inline; filename="agenda-trancas.ics"')
  res.status(200).send(body)
})

export const postEventCtrl = asyncHandler(async (req, res) => {
  const item = await createEvent(req.body || {})
  res.status(201).json({ ok: true, item })
})

export const putEventCtrl = asyncHandler(async (req, res) => {
  const item = await updateEvent(req.params.id, req.body || {})
  res.status(200).json({ ok: true, item })
})

export const deleteEventCtrl = asyncHandler(async (req, res) => {
  await removeEvent(req.params.id)
  res.status(200).json({ ok: true })
})
