import {
  createMapPlace,
  deleteMapPlace,
  findMapPlaceById,
  findMapPlaceBySlug,
  listMapCategories,
  listMapPlaces,
  updateMapCategory,
  updateMapPlace,
} from '../models/mapPlaces.model.js'
import { slugify } from '../utils/slugify.js'
import { AppError } from '../utils/AppError.js'

function asBool(v, fallback = true) {
  if (v === undefined || v === null || v === '') return fallback
  return v === true || v === 1 || v === '1' || v === 'true'
}

export async function getPublicMap() {
  const [categories, places] = await Promise.all([
    listMapCategories(),
    listMapPlaces({ includeHidden: false }),
  ])
  return {
    center: { lat: -26.2312, lng: -65.2818 },
    zoom: 14,
    categories: categories.filter((c) => c.isActive),
    places,
  }
}

export async function getAdminMapPlaces() {
  const [categories, places] = await Promise.all([
    listMapCategories(),
    listMapPlaces({ includeHidden: true }),
  ])
  return { categories, places }
}

export async function getPublicPlace(slug) {
  const item = await findMapPlaceBySlug(slug)
  if (!item) throw new AppError('Lugar no encontrado.', 404)
  return item
}

export async function createPlace(payload) {
  const name = String(payload.name || '').trim()
  if (!name) throw new AppError('El nombre es obligatorio.', 400)
  const lat = Number(payload.lat)
  const lng = Number(payload.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new AppError('Las coordenadas son obligatorias.', 400)
  }
  return createMapPlace({
    name,
    slug: slugify(payload.slug || name),
    categorySlug: payload.categorySlug || 'municipio',
    description: payload.description,
    address: payload.address,
    lat,
    lng,
    phone: payload.phone,
    whatsapp: payload.whatsapp,
    hours: payload.hours || null,
    imageUrl: payload.imageUrl,
    internalPath: payload.internalPath,
    isVisible: asBool(payload.isVisible, true),
    sortOrder: Number(payload.sortOrder) || 0,
  })
}

export async function updatePlace(id, payload) {
  const existing = await findMapPlaceById(Number(id))
  if (!existing) throw new AppError('Lugar no encontrado.', 404)
  const data = { ...payload }
  if (payload.slug || payload.name) data.slug = slugify(payload.slug || payload.name || existing.name)
  if (payload.lat !== undefined) data.lat = Number(payload.lat)
  if (payload.lng !== undefined) data.lng = Number(payload.lng)
  if (payload.isVisible !== undefined) data.isVisible = asBool(payload.isVisible)
  return updateMapPlace(existing.id, data)
}

export async function removePlace(id) {
  const ok = await deleteMapPlace(Number(id))
  if (!ok) throw new AppError('Lugar no encontrado.', 404)
}

export async function saveCategory(id, payload) {
  const item = await updateMapCategory(Number(id), payload)
  if (!item) throw new AppError('Categoría no encontrada.', 404)
  return item
}
