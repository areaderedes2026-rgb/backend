function fold(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export const HOME_NEWS_CATEGORY_NAMES = [
  'Obras',
  'Social',
  'Salud',
  'Educación',
  'Cultura',
  'Deportes',
  'Institucional',
  'Atención',
]

/** Infiere categoría a partir del texto. Solo para notas sin categoría útil. */
export function guessNewsCategory(title, summary = '', body = '') {
  const t = fold(`${title} ${summary} ${body.slice(0, 400)}`)
  if (/paviment|obras publicas|obra publica|\bobras\b|asfalt|alcantarill|maquinaria|topadora|calle|vereda|ligong/.test(t)) {
    return 'Obras'
  }
  if (/vacun|hospital|salud|medico|medica|enfermer|caps|epidemi|profesional/.test(t)) {
    return 'Salud'
  }
  if (/beca|unsta|escuela|colegio|educaci|alumno|docente|ingresante|convenio|taller academ/.test(t)) {
    return 'Educación'
  }
  if (/comedor|merendero|asistencia social|\bsocial\b|cierre anual|villa vieja/.test(t)) {
    return 'Social'
  }
  if (/operativo|atencion territorial|atencion al vecino|benjamin paz/.test(t)) {
    return 'Atención'
  }
  if (/cultura|teatro|folclor|musica|danza|historia|navidad|feria cultural|artista/.test(t)) {
    return 'Cultura'
  }
  return null
}

export function categoryNeedsGuess(name, slug) {
  const n = fold(name)
  const s = fold(slug)
  return !n || n === 'general' || s === 'general'
}
