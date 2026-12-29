import { getSitePageBannerRow } from '../models/sitePageBanner.model.js'
import { getTourismGuideRow, upsertTourismGuideRow } from '../models/tourismGuide.model.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import { limited, phone, webUrl } from '../utils/fields.js'

const MAX_ITINERARIES = 8
const MAX_STOPS = 12
const MAX_USEFUL = 12
const list = (value) => (Array.isArray(value) ? value : [])

function lines(value, max, length, label) {
  const out = list(value)
    .map((line) => limited(line, length, label))
    .filter(Boolean)
  if (out.length > max) throw new AppError(`${label}: hasta ${max} renglones.`, 400)
  return out
}

function readGuide(payload) {
  const email = limited(payload?.contact?.email, 180, 'El correo')
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new AppError('Revisá el correo de contacto.', 400)
  const itineraries = list(payload?.itineraries).map((item, i) => {
    const title = limited(item?.title, 120, 'El nombre del recorrido')
    const stops = lines(item?.stops, MAX_STOPS, 160, 'Paradas')
    if (!title) throw new AppError('Hay un recorrido sin nombre.', 400)
    if (stops.length < 2) throw new AppError(`«${title}»: cargá al menos dos paradas.`, 400)
    return {
      id: limited(item?.id, 60, 'El recorrido') || `recorrido-${Date.now()}-${i}`,
      title,
      description: limited(item?.description, 600, 'La descripción del recorrido'),
      stops,
    }
  })
  if (itineraries.length > MAX_ITINERARIES) throw new AppError(`Se pueden cargar hasta ${MAX_ITINERARIES} recorridos.`, 400)
  return {
    heroImageUrl: webUrl(payload?.heroImageUrl, 'La foto de portada'),
    howToArrive: limited(payload?.howToArrive, 2000, 'Cómo llegar'),
    contact: {
      name: limited(payload?.contact?.name, 120, 'La oficina'),
      phone: phone(payload?.contact?.phone, 'El teléfono'),
      whatsapp: phone(payload?.contact?.whatsapp, 'WhatsApp'),
      email,
      hours: limited(payload?.contact?.hours, 160, 'El horario'),
    },
    useful: lines(payload?.useful, MAX_USEFUL, 240, 'Datos útiles'),
    itineraries,
  }
}

const EMPTY = { howToArrive: '', contact: { name: '', phone: '', whatsapp: '', email: '', hours: '' }, useful: [], itineraries: [] }

/** Hasta que se elija otra, la portada es la que ya estaba cargada en la página de Turismo. */
export async function getTourismGuidePublic() {
  const row = await getTourismGuideRow()
  if (row && 'howToArrive' in row) return row
  const banner = await getSitePageBannerRow('tourism').catch(() => null)
  return { ...EMPTY, heroImageUrl: banner?.heroImageUrl || '', updatedAt: null }
}

export async function saveTourismGuide(payload) {
  const data = readGuide(payload)
  const current = await getTourismGuideRow()
  // Sin fecha, quien guarda abrió la guía cuando todavía no se había guardado nunca.
  if (current && 'howToArrive' in current) {
    assertOptimisticLock(payload?.expectedUpdatedAt || new Date(0), current.updatedAt, 'contenido', Boolean(payload?.forceOverwrite))
  }
  return upsertTourismGuideRow(data)
}
