import { randomUUID } from 'node:crypto'
import { changeVenues, readVenues } from '../models/venues.model.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { limited, phone, sortedIds, spot, text, webUrl } from '../utils/fields.js'

const MAX_VENUES = 200
const byOrder = (a, b) =>
  (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0) || String(a.name).localeCompare(String(b.name), 'es')

function readVenue(payload) {
  const name = limited(payload?.name, 180, 'El nombre')
  if (!name) throw new AppError('Falta el nombre.', 400)
  const category = limited(payload.category, 60, 'El tipo')
  if (!category || category === 'Todos') throw new AppError('Elegí el tipo.', 400)
  const services = (Array.isArray(payload.services) ? payload.services : []).map((item) => limited(item, 40, 'El servicio')).filter(Boolean)
  return {
    name,
    category,
    location: limited(payload.location, 320, 'La dirección'),
    phone: phone(payload.phone, 'El teléfono'),
    whatsapp: phone(payload.whatsapp, 'WhatsApp'),
    instagram: limited(payload.instagram, 180, 'Instagram'),
    description: limited(payload.description, 2500, 'La descripción'),
    imageUrl: webUrl(payload.imageUrl, 'La foto'),
    hours: limited(payload.hours, 180, 'El horario'),
    mapsUrl: webUrl(payload.mapsUrl, 'El enlace de Google Maps'),
    services: [...new Set(services)].slice(0, 20),
    isActive: payload.isActive !== false,
    ...spot(payload),
  }
}

function place(venues, id) {
  const index = venues.findIndex((venue) => String(venue.id) === String(id))
  if (index < 0) throw new AppError('Ese local no existe o fue eliminado.', 404)
  return index
}

/** Un cero guardado de antes es "sin cargar", no una coordenada. */
const clean = (venue) => (Number(venue.lat) && Number(venue.lng) ? venue : { ...venue, lat: null, lng: null })

/** Un tipo nuevo queda disponible para los próximos. */
const withCategory = (categories, name) => (categories.includes(name) ? categories : [...categories, name])

const stamp = () => new Date().toISOString()

export async function listVenues(kind, { onlyActive = true } = {}) {
  const { venues, categories } = await readVenues(kind)
  return {
    items: venues.filter((venue) => text(venue?.name) && (!onlyActive || venue.isActive !== false)).map(clean).sort(byOrder),
    categories: categories.filter((name) => name && name !== 'Todos'),
  }
}

export function createVenue(kind, payload) {
  const data = readVenue(payload)
  return changeVenues(kind, ({ venues, categories }) => {
    if (venues.length >= MAX_VENUES) throw new AppError(`Entran hasta ${MAX_VENUES}.`, 400)
    const sortOrder = Math.max(-1, ...venues.map((venue) => Number(venue.sortOrder) || 0)) + 1
    const venue = { ...data, id: randomUUID().slice(0, 13), sortOrder, updatedAt: stamp() }
    return { venues: [...venues, venue], categories: withCategory(categories, venue.category), result: venue }
  })
}

export function updateVenue(kind, id, payload) {
  const data = readVenue(payload)
  return changeVenues(kind, ({ venues, categories }) => {
    const index = place(venues, id)
    const current = venues[index]
    // Los locales de antes no tienen fecha: quien los abrió así, guarda contra "nunca".
    assertOptimisticLock(payload.expectedUpdatedAt || new Date(0), current.updatedAt, 'registro', Boolean(payload.forceOverwrite))
    const venue = { ...current, ...data, updatedAt: stamp() }
    return { venues: venues.with(index, venue), categories: withCategory(categories, venue.category), result: venue }
  })
}

export function showVenue(kind, id, isActive) {
  return changeVenues(kind, ({ venues, categories }) => {
    const index = place(venues, id)
    const venue = { ...venues[index], isActive: isActive === true, updatedAt: stamp() }
    return { venues: venues.with(index, venue), categories, result: venue }
  })
}

export function removeVenue(kind, id) {
  return changeVenues(kind, ({ venues, categories }) => ({ venues: venues.toSpliced(place(venues, id), 1), categories }))
}

export async function orderVenues(kind, ids) {
  await changeVenues(kind, ({ venues, categories }) => {
    const order = sortedIds(ids, venues.map((venue) => venue.id))
    return { venues: venues.map((venue) => ({ ...venue, sortOrder: order.indexOf(String(venue.id)) })).sort(byOrder), categories }
  })
  return listVenues(kind, { onlyActive: false })
}
