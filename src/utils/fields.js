import { AppError } from './AppError.js'

export const text = (value) => String(value ?? '').trim()

/** Texto con tope: si se pasa avisa, en vez de cortarlo en silencio. */
export function limited(value, max, label) {
  const out = text(value).replace(/\r\n/g, '\n')
  if (out.length > max) throw new AppError(`${label}: hasta ${max} caracteres.`, 400)
  return out
}

export function webUrl(value, label) {
  const out = limited(value, 2048, label)
  if (out && !/^https?:\/\//i.test(out)) throw new AppError(`${label} tiene que empezar con https://.`, 400)
  return out
}

export function photoList(value, max) {
  const list = (Array.isArray(value) ? value : []).map((item) => webUrl(item, 'La foto')).filter(Boolean)
  if (list.length > max) throw new AppError(`Se pueden cargar hasta ${max} fotos.`, 400)
  return [...new Set(list)]
}

export function phone(value, label) {
  const out = limited(value, 60, label)
  if (out && (/[^\d\s()+\-./]/.test(out) || out.replace(/\D/g, '').length < 3)) {
    throw new AppError(`${label}: escribí solo el número.`, 400)
  }
  return out
}

/** La ubicación es opcional, pero va completa. Un cero es "sin cargar", no un punto en el océano. */
export function spot(payload) {
  const [lat, lng] = [payload?.lat, payload?.lng].map((n) => (n === '' || n == null ? null : Number(n)))
  if (!lat && !lng && lat === lat && lng === lng) return { lat: null, lng: null }
  if (!lat || !lng || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    throw new AppError('Marcá de nuevo la ubicación en el mapa.', 400)
  }
  return { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) }
}

/** `ids` tiene que traer exactamente los registros que existen. */
export function sortedIds(ids, current) {
  const list = Array.isArray(ids) ? ids.map(String) : []
  if (new Set(list).size !== current.length || list.length !== current.length || !current.every((id) => list.includes(String(id)))) {
    throw new AppError('La lista cambió mientras la ordenabas. Recargá y probá de nuevo.', 400)
  }
  return list
}
