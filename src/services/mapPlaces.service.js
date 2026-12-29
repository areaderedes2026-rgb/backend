import {
  countEventsByPlace,
  createMapCategory,
  createMapPlace,
  deleteMapCategory,
  deleteMapPlace,
  findMapPlaceById,
  findMapPlaceBySlug,
  isPlaceSlugTaken,
  listMapCategories,
  listMapPlaces,
  reorderMapCategories,
  setMapPlaceVisible,
  updateMapCategory,
  updateMapPlace,
} from '../models/mapPlaces.model.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { slugify } from '../utils/slugify.js'

const MAX_SLOTS = 8
/** Las obras se suman solas al mapa con su propia capa. */
const RESERVED_LAYERS = ['obras']

const text = (value) => String(value ?? '').trim()

function limited(value, max, label) {
  const out = text(value)
  if (out.length > max) throw new AppError(`${label}: hasta ${max} caracteres.`, 400)
  return out
}

function fold(value) {
  return text(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function coordinate(value, max) {
  const n = value === '' || value === null ? NaN : Number(value)
  if (!Number.isFinite(n) || Math.abs(n) > max || n === 0) {
    throw new AppError('Marcá en el mapa dónde queda el lugar.', 400)
  }
  return Number(n.toFixed(7))
}

function phone(value, label) {
  const out = limited(value, 40, label)
  if (out && (/[^\d\s()+\-./]/.test(out) || out.replace(/\D/g, '').length < 3)) {
    throw new AppError(`${label}: escribí solo el número.`, 400)
  }
  return out
}

function link(value) {
  const out = limited(value, 220, 'El enlace')
  if (out && !/^\/(?!\/)/.test(out) && !/^https?:\/\/\S+\.\S+/i.test(out)) {
    throw new AppError('El enlace tiene que ser una página del sitio (/services) o una dirección web completa.', 400)
  }
  return out
}

function image(value) {
  const out = limited(value, 2048, 'La foto')
  if (out && !/^https?:\/\//i.test(out)) throw new AppError('La foto no es válida.', 400)
  return out
}

function readHours(value) {
  if (!Array.isArray(value)) return []
  if (value.length > MAX_SLOTS) throw new AppError(`Se pueden cargar hasta ${MAX_SLOTS} horarios.`, 400)
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  return value.map((slot) => {
    const days = [...new Set((Array.isArray(slot?.days) ? slot.days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    if (!days.length || !time.test(slot.open) || !time.test(slot.close)) {
      throw new AppError('Cada horario necesita días, apertura y cierre.', 400)
    }
    return { days: days.sort(), open: slot.open, close: slot.close }
  })
}

async function readPlace(payload) {
  const name = limited(payload?.name, 180, 'El nombre')
  if (!name) throw new AppError('Falta el nombre del lugar.', 400)
  const categorySlug = text(payload.categorySlug)
  if (!(await listMapCategories()).some((category) => category.slug === categorySlug)) {
    throw new AppError('Elegí en qué capa va el lugar.', 400)
  }
  return {
    name,
    categorySlug,
    description: limited(payload.description, 400, 'La descripción'),
    address: limited(payload.address, 220, 'La dirección'),
    lat: coordinate(payload.lat, 90),
    lng: coordinate(payload.lng, 180),
    phone: phone(payload.phone, 'El teléfono'),
    whatsapp: phone(payload.whatsapp, 'El WhatsApp'),
    hours: readHours(payload.hours),
    imageUrl: image(payload.imageUrl),
    internalPath: link(payload.internalPath),
    isVisible: payload.isVisible !== false,
  }
}

/** Sin revisar, el horario es supuesto: no se publica. */
const publicPlace = (place) => (place.needsReview ? { ...place, hours: [] } : place)

export async function getPublicMap() {
  const [categories, places] = await Promise.all([listMapCategories(), listMapPlaces()])
  const active = categories.filter((category) => category.isActive)
  const slugs = new Set(active.map((category) => category.slug))
  return {
    center: { lat: -26.2312, lng: -65.2818 },
    zoom: 14,
    categories: active,
    places: places.filter((place) => slugs.has(place.categorySlug)).map(publicPlace),
  }
}

export async function getAdminMapPlaces() {
  const [categories, places, events] = await Promise.all([
    listMapCategories(),
    listMapPlaces({ includeHidden: true }),
    // Es solo un dato de ayuda: sin él, el panel funciona igual.
    countEventsByPlace().catch(() => ({})),
  ])
  return { categories, places: places.map((place) => ({ ...place, events: events[place.slug] || 0 })) }
}

export async function getPublicPlace(slug) {
  const item = await findMapPlaceBySlug(slug)
  if (!item) throw new AppError('Lugar no encontrado.', 404)
  return publicPlace(item)
}

async function existingPlace(id) {
  const item = await findMapPlaceById(Number(id))
  if (!item) throw new AppError('Ese lugar ya no existe.', 404)
  return item
}

export async function createPlace(payload) {
  const data = await readPlace(payload)
  const base = slugify(data.name).slice(0, 150)
  let slug = base
  for (let n = 2; await isPlaceSlugTaken(slug); n += 1) slug = `${base}-${n}`
  return createMapPlace(slug, data)
}

export async function updatePlace(id, payload) {
  const existing = await existingPlace(id)
  assertOptimisticLock(payload?.expectedUpdatedAt, existing.updatedAt, 'lugar', payload?.forceOverwrite === true)
  return updateMapPlace(existing.id, await readPlace(payload))
}

export async function setPlaceVisible(id, visible) {
  const existing = await existingPlace(id)
  return setMapPlaceVisible(existing.id, visible === true)
}

export async function removePlace(id) {
  const ok = await deleteMapPlace(Number(id))
  if (!ok) throw new AppError('Ese lugar ya no existe.', 404)
}

/** Datos de una capa, comprobando que no repita el nombre de otra. */
function readCategory(payload, others) {
  const name = limited(payload?.name, 40, 'El nombre')
  if (!name) throw new AppError('Falta el nombre de la capa.', 400)
  if (RESERVED_LAYERS.includes(slugify(name)) || others.some((category) => fold(category.name) === fold(name))) {
    throw new AppError(`Ya hay una capa llamada «${name}».`, 400)
  }
  const color = text(payload.color)
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new AppError('Elegí un color.', 400)
  const icon = text(payload.icon)
  if (!/^[a-z]{2,40}$/.test(icon)) throw new AppError('Elegí un ícono.', 400)
  return { name, color, icon, isActive: payload.isActive !== false }
}

export async function createCategory(payload) {
  const categories = await listMapCategories()
  const data = readCategory(payload, categories)
  const base = slugify(data.name).slice(0, 70)
  let slug = base
  for (let n = 2; categories.some((category) => category.slug === slug); n += 1) slug = `${base}-${n}`
  await createMapCategory(slug, data)
  return listMapCategories()
}

async function existingCategory(id) {
  const categories = await listMapCategories()
  const category = categories.find((item) => item.id === String(id))
  if (!category) throw new AppError('Esa capa ya no existe.', 404)
  return { category, others: categories.filter((item) => item !== category) }
}

export async function saveCategory(id, payload) {
  const { category, others } = await existingCategory(id)
  await updateMapCategory(category.id, readCategory(payload, others))
  return listMapCategories()
}

export async function sortCategories(ids) {
  await reorderMapCategories((Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger))
  return listMapCategories()
}

export async function removeCategory(id) {
  const { category } = await existingCategory(id)
  const places = await listMapPlaces({ includeHidden: true })
  if (places.some((place) => place.categorySlug === category.slug)) {
    throw new AppError('Esa capa tiene lugares. Pasalos a otra antes de eliminarla.', 400)
  }
  await deleteMapCategory(category.id)
  return listMapCategories()
}
