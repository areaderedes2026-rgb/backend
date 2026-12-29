import {
  createTourismPlaceRow,
  deleteTourismPlaceRow,
  findTourismPlaceById,
  findTourismPlaceByName,
  findTourismPlaceBySlug,
  findTourismPlaceBySlugAny,
  listTourismPlaces,
  nextTourismSortOrder,
  setTourismPlaceActive,
  sortTourismPlaces,
  updateTourismPlaceRow,
} from '../models/tourismPlace.model.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { limited, phone, photoList, sortedIds, spot, webUrl } from '../utils/fields.js'
import { slugify } from '../utils/slugify.js'

const MAX_GALLERY = 18

function readPlace(payload) {
  const name = limited(payload?.name, 180, 'El nombre')
  if (!name) throw new AppError('Falta el nombre del lugar.', 400)
  const category = limited(payload.category, 80, 'El tipo')
  if (!category) throw new AppError('Elegí qué tipo de lugar es.', 400)
  const fullDescription = limited(payload.fullDescription, 10000, 'La descripción')
  if (!fullDescription) throw new AppError('Falta la descripción del lugar.', 400)
  const contactEmail = limited(payload.contactEmail, 180, 'El correo')
  if (contactEmail && !/^\S+@\S+\.\S+$/.test(contactEmail)) throw new AppError('Revisá el correo.', 400)
  return {
    name,
    category,
    fullDescription,
    shortDescription: limited(payload.shortDescription, 1200, 'La bajada'),
    imageUrl: webUrl(payload.imageUrl, 'La foto'),
    gallery: photoList(payload.gallery, MAX_GALLERY),
    address: limited(payload.address, 260, 'La dirección'),
    howToGet: limited(payload.howToGet, 2500, 'Cómo llegar'),
    mapExternalUrl: webUrl(payload.mapExternalUrl, 'El enlace de Google Maps'),
    contactPhone: phone(payload.contactPhone, 'El teléfono'),
    contactWhatsapp: phone(payload.contactWhatsapp, 'WhatsApp'),
    contactEmail,
    visitingHours: limited(payload.visitingHours, 180, 'El horario'),
    cost: limited(payload.cost, 220, 'La entrada'),
    accessibility: limited(payload.accessibility, 800, 'La accesibilidad'),
    tips: limited(payload.tips, 800, 'Los consejos'),
    isActive: payload.isActive !== false,
    ...spot(payload),
  }
}

async function freeSlug(name) {
  const root = slugify(name).slice(0, 80)
  for (let i = 1; ; i += 1) {
    const slug = i === 1 ? root : `${root}-${i}`
    if (!(await findTourismPlaceBySlugAny(slug))) return slug
  }
}

async function assertFreeName(name, id = 0) {
  const same = await findTourismPlaceByName(name)
  if (same && same.id !== id) throw new AppError('Ya hay otro lugar con ese nombre.', 400)
}

async function requirePlace(id) {
  const place = await findTourismPlaceById(Number(id) || 0)
  if (!place) throw new AppError('Ese lugar no existe o fue eliminado.', 404)
  return place
}

export const getTourismPlacesPublic = () => listTourismPlaces({ onlyActive: true })

export const getTourismPlacesAdmin = () => listTourismPlaces()

export async function getTourismPlacePublicBySlug(slug) {
  const place = await findTourismPlaceBySlug(String(slug || ''))
  if (!place) throw new AppError('Lugar turístico no encontrado.', 404)
  return place
}

export async function createTourismPlace(payload) {
  const data = readPlace(payload)
  await assertFreeName(data.name)
  return createTourismPlaceRow({
    ...data,
    slug: await freeSlug(data.name),
    mapEmbedUrl: '',
    sortOrder: await nextTourismSortOrder(),
  })
}

/** El enlace no cambia aunque cambie el nombre: lo que ya se compartió sigue andando. */
export async function editTourismPlace(id, payload) {
  const current = await requirePlace(id)
  const data = readPlace(payload)
  assertOptimisticLock(payload.expectedUpdatedAt, current.updatedAt, 'lugar', Boolean(payload.forceOverwrite))
  await assertFreeName(data.name, current.id)
  return updateTourismPlaceRow(current.id, { ...current, ...data })
}

export async function showTourismPlace(id, isActive) {
  const place = await requirePlace(id)
  return setTourismPlaceActive(place.id, isActive === true)
}

export async function orderTourismPlaces(ids) {
  const current = await listTourismPlaces()
  await sortTourismPlaces(sortedIds(ids, current.map((place) => place.id)))
  return listTourismPlaces()
}

export async function removeTourismPlace(id) {
  const place = await requirePlace(id)
  await deleteTourismPlaceRow(place.id)
}
