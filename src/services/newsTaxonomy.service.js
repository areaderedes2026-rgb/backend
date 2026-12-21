import {
  createCategoryRow,
  ensureCategoryTaxonomyColumns,
  findCategoryByName,
  listCategories,
  markKnownPrincipalCategories,
  updateCategoryRow,
} from '../models/category.model.js'
import { addNewsTag, ensureNewsTagsTable } from '../models/newsTag.model.js'
import { listNewsForTaxonomy, setNewsCategoryId } from '../models/news.model.js'
import { guessNewsCategory } from '../utils/newsCategoryGuess.js'
import { slugify } from '../utils/slugify.js'

const PRINCIPALS = [
  { name: 'Obras', home: true, order: 10 },
  { name: 'Social', home: true, order: 20 },
  { name: 'Salud', home: true, order: 30 },
  { name: 'Educación', home: true, order: 40 },
  { name: 'Cultura', home: true, order: 50 },
  { name: 'Deportes', home: true, order: 60 },
  { name: 'Institucional', home: false, order: 70 },
  { name: 'Atención', home: false, order: 80 },
]

function fold(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Operativos queda etiqueta; la nota pasa a Atención. */
const RULES = [
  { keys: ['obras', 'obras publicas'], type: 'principal', target: 'Obras' },
  { keys: ['social', 'sociales'], type: 'principal', target: 'Social' },
  { keys: ['salud'], type: 'principal', target: 'Salud' },
  { keys: ['educacion'], type: 'principal', target: 'Educación' },
  { keys: ['cultura'], type: 'principal', target: 'Cultura' },
  { keys: ['deportes', 'deporte'], type: 'principal', target: 'Deportes' },
  { keys: ['institucional'], type: 'principal', target: 'Institucional' },
  { keys: ['atencion'], type: 'principal', target: 'Atención' },
  { keys: ['operativos'], type: 'tag', target: 'Operativos', principal: 'Atención' },
  { keys: ['adultos mayores'], type: 'tag', target: 'Adultos Mayores', principal: 'Social' },
  { keys: ['anses'], type: 'tag', target: 'ANSES', principal: 'Social' },
  { keys: ['benjamin paz'], type: 'tag', target: 'Benjamín Paz', principal: 'Atención' },
  { keys: ['biblioteca'], type: 'tag', target: 'Biblioteca', principal: 'Cultura' },
  { keys: ['bomberos'], type: 'tag', target: 'Bomberos', principal: 'Institucional' },
  { keys: ['clima'], type: 'tag', target: 'Clima', principal: 'Institucional' },
  { keys: ['fiesta del caballo'], type: 'tag', target: 'Fiesta del Caballo', principal: 'Cultura' },
  { keys: ['capacitaciones', 'capacitacione'], type: 'tag', target: 'Capacitaciones', principal: 'Educación' },
  { keys: ['transito'], type: 'tag', target: 'Tránsito', principal: 'Obras' },
  { keys: ['dia del nino', 'dia del niño'], type: 'tag', target: 'Día del Niño', principal: 'Social' },
  { keys: ['medio ambiente', 'ambiente'], type: 'tag', target: 'Medio ambiente', principal: 'Obras' },
  { keys: ['agua'], type: 'tag', target: 'Agua', principal: 'Obras' },
  { keys: ['cloacas'], type: 'tag', target: 'Cloacas', principal: 'Obras' },
  { keys: ['alumbrado'], type: 'tag', target: 'Alumbrado', principal: 'Obras' },
  { keys: ['pavimentacion'], type: 'tag', target: 'Pavimentación', principal: 'Obras' },
  { keys: ['comedor'], type: 'tag', target: 'Comedor', principal: 'Social' },
  { keys: ['merendero'], type: 'tag', target: 'Merendero', principal: 'Social' },
  { keys: ['vacunacion'], type: 'tag', target: 'Vacunación', principal: 'Salud' },
  { keys: ['hospital'], type: 'tag', target: 'Hospital', principal: 'Salud' },
  { keys: ['caps'], type: 'tag', target: 'CAPS', principal: 'Salud' },
  { keys: ['escuela'], type: 'tag', target: 'Escuela', principal: 'Educación' },
  { keys: ['becas'], type: 'tag', target: 'Becas', principal: 'Educación' },
  { keys: ['concejo'], type: 'tag', target: 'Concejo', principal: 'Institucional' },
  { keys: ['intendencia'], type: 'tag', target: 'Intendencia', principal: 'Institucional' },
  { keys: ['homenaje'], type: 'tag', target: 'Homenaje', principal: 'Institucional' },
  { keys: ['efemerides'], type: 'tag', target: 'Efemérides', principal: 'Institucional' },
  { keys: ['navidad'], type: 'tag', target: 'Navidad', principal: 'Cultura' },
  { keys: ['feria'], type: 'tag', target: 'Feria', principal: 'Cultura' },
  { keys: ['musica'], type: 'tag', target: 'Música', principal: 'Cultura' },
  { keys: ['teatro'], type: 'tag', target: 'Teatro', principal: 'Cultura' },
  { keys: ['futbol'], type: 'tag', target: 'Fútbol', principal: 'Deportes' },
  { keys: ['padel'], type: 'tag', target: 'Pádel', principal: 'Deportes' },
  { keys: ['complejo deportivo'], type: 'tag', target: 'Complejo Deportivo', principal: 'Deportes' },
  { keys: ['alto el milagro'], type: 'tag', target: 'Alto El Milagro', principal: 'Obras' },
  { keys: ['villa vieja'], type: 'tag', target: 'Villa Vieja', principal: 'Social' },
  { keys: ['centro'], type: 'tag', target: 'Centro', principal: 'Institucional' },
  { keys: ['san pedro de colalao'], type: 'tag', target: 'San Pedro de Colalao', principal: 'Atención' },
  { keys: ['choromoro'], type: 'tag', target: 'Choromoro', principal: 'Atención' },
  { keys: ['general'], type: 'principal', target: 'Institucional' },
]

function resolveRule(name) {
  const key = fold(name)
  if (!key) return null
  return RULES.find((rule) => rule.keys.includes(key)) || null
}

async function ensureNamed(name, kind, extra = {}) {
  let row = await findCategoryByName(name)
  if (!row) {
    row = await createCategoryRow({
      name,
      slug: slugify(name),
      kind,
      showOnHome: Boolean(extra.showOnHome),
      homeOrder: extra.homeOrder || 0,
      sortOrder: extra.homeOrder || 0,
    })
  } else {
    await updateCategoryRow(row.id, {
      kind,
      showOnHome: kind === 'principal' ? Boolean(extra.showOnHome) : false,
      homeOrder: extra.homeOrder != null ? extra.homeOrder : row.home_order,
    })
    row = await findCategoryByName(name)
  }
  return row
}

export async function migrateApprovedNewsTaxonomy() {
  await ensureCategoryTaxonomyColumns()
  await ensureNewsTagsTable()

  const principalRows = new Map()
  for (const item of PRINCIPALS) {
    const row = await ensureNamed(item.name, 'principal', {
      showOnHome: item.home,
      homeOrder: item.order,
    })
    principalRows.set(item.name, row)
  }
  await markKnownPrincipalCategories(PRINCIPALS.map((p) => p.name))

  const news = await listNewsForTaxonomy()
  let moved = 0
  let tagged = 0

  for (const item of news) {
    const rule = resolveRule(item.category_name)
    let principalName = 'Institucional'
    let tagName = null

    if (!rule) {
      principalName =
        guessNewsCategory(item.title, item.summary, item.body || '') || 'Institucional'
      const current = String(item.category_name || '').trim()
      if (current && fold(current) !== fold(principalName)) tagName = current
    } else if (rule.type === 'tag') {
      principalName = rule.principal
      tagName = rule.target
    } else {
      principalName = rule.target
    }

    const principal = principalRows.get(principalName) || (await ensureNamed(principalName, 'principal'))
    if (Number(item.category_id) !== Number(principal.id)) {
      await setNewsCategoryId(item.id, principal.id)
      moved += 1
    }
    if (tagName) {
      const tag = await ensureNamed(tagName, 'tag')
      await addNewsTag(item.id, tag.id)
      tagged += 1
    }
  }

  const cats = await listCategories()
  const principalFolds = new Set(PRINCIPALS.map((p) => fold(p.name)))
  for (const cat of cats) {
    if (principalFolds.has(fold(cat.name))) continue
    const rule = resolveRule(cat.name)
    const canonical = rule?.type === 'tag' ? rule.target : cat.name
    const data = { kind: 'tag', showOnHome: false }
    if (canonical && fold(canonical) !== fold(cat.name)) {
      const clash = await findCategoryByName(canonical)
      if (!clash) data.name = canonical
    }
    await updateCategoryRow(cat.id, data)
  }

  return { news: news.length, moved, tagged }
}
