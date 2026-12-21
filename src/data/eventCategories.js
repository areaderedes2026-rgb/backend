export const EVENT_CATEGORIES = [
  { slug: 'tradicion', name: 'Tradición', color: '#F2B33D', icon: 'star', sortOrder: 10 },
  { slug: 'musica', name: 'Música', color: '#2F8FE0', icon: 'music', sortOrder: 20 },
  { slug: 'cultura', name: 'Cultura', color: '#6A5AE0', icon: 'culture', sortOrder: 30 },
  { slug: 'deportes', name: 'Deportes', color: '#1F9D6B', icon: 'sport', sortOrder: 40 },
  { slug: 'institucional', name: 'Institucional', color: '#0B1B2B', icon: 'home', sortOrder: 50 },
  { slug: 'ferias', name: 'Ferias', color: '#E04646', icon: 'fair', sortOrder: 60 },
  { slug: 'educacion', name: 'Educación', color: '#2F8FE0', icon: 'school', sortOrder: 70 },
]

export function guessEventCategory(title = '', place = '') {
  const t = `${title} ${place}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (/pesebre|gauch|caballo|tradicion|folklore|jineteada/.test(t)) return 'tradicion'
  if (/musical|musica|recital|concierto|banda|canto/.test(t)) return 'musica'
  if (/feria|expo|mercado/.test(t)) return 'ferias'
  if (/padel|deporte|carrera|futbol|cancha|complejo/.test(t)) return 'deportes'
  if (/escuela|taller|capacit|educacion|jardin/.test(t)) return 'educacion'
  if (/concejo|municipal|acta|inauguracion institucional/.test(t)) return 'institucional'
  return 'cultura'
}
