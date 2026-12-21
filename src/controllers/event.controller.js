import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createEvent,
  getEventCategories,
  getPublicCalendarIcs,
  getPublicEventBySlug,
  listAdminEvents,
  listPublicEvents,
  removeEvent,
  saveEventCategory,
  updateEvent,
} from '../services/event.service.js'

export const listEventsCtrl = asyncHandler(async (_req, res) => {
  const items = await listPublicEvents()
  res.status(200).json({ ok: true, items })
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

export const calendarIcsCtrl = asyncHandler(async (req, res) => {
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https'
  const host = req.get('x-forwarded-host') || req.get('host') || ''
  const origin = host ? `${proto}://${host}`.replace(/\/$/, '') : ''
  const body = await getPublicCalendarIcs(origin)
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="agenda-trancas.ics"')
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
