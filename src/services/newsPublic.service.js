import {
  argentinaDay,
  findFeatured,
  findFeed,
  findLatestWithPhoto,
  findMostRead,
  findNeighbor,
  findPublicByIds,
  findPublishedDates,
  findRelated,
  findUsedCategories,
  findViewsSince,
  readNewsSettings,
  writeNewsSettings,
} from '../models/newsPublic.model.js'
import { findCategoryBySlug } from '../models/category.model.js'
import { countNewsByCategory } from '../models/newsTag.model.js'
import { AppError } from '../utils/AppError.js'

const MAX_TOPICS = 4

function readingMinutes(...parts) {
  const words = parts.join(' ').trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

/** Datos de una tarjeta: nunca incluye el cuerpo ni quién cargó la nota. */
function toCard(row) {
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    category: row.category_name || '',
    categorySlug: row.category_slug || '',
    imageUrl: row.image_url || null,
    coverCaption: row.cover_caption || '',
    coverFocal: row.cover_focal || '',
    minutes: readingMinutes(row.summary || '', row.body || '', row.highlight_text || ''),
  }
}

/** "2026-12" o "2026" a un rango de fechas en hora argentina. */
function periodRange(value) {
  if (!value) return {}
  const [year, month] = String(value).split('-').map(Number)
  const at = (y, m) => new Date(`${y}-${String(m).padStart(2, '0')}-01T00:00:00-03:00`)
  if (!month) return { from: at(year, 1), to: at(year + 1, 1) }
  return { from: at(year, month), to: month === 12 ? at(year + 1, 1) : at(year, month + 1) }
}

export async function getNewsFeed(params = {}) {
  const offset = Number(params.offset) || 0
  const limit = Number(params.limit) || 9
  const words = String(params.q || '').trim().split(/\s+/).filter(Boolean).slice(0, 8)

  let categoryId = null
  if (params.cat) {
    const category = await findCategoryBySlug(params.cat)
    if (!category) return { items: [], total: 0 }
    categoryId = category.id
  }
  const excludeIds =
    params.sinDestacadas === '1' ? (await findFeatured()).map((row) => row.id) : []

  const { total, rows } = await findFeed({
    filters: { words, categoryId, excludeIds, ...periodRange(params.mes) },
    oldestFirst: params.orden === 'antiguas',
    offset,
    limit,
  })
  return { items: rows.map(toCard), total }
}

function buildArchive(dates) {
  const totals = new Map()
  for (const date of dates) {
    if (!date) continue
    const month = argentinaDay(new Date(date)).slice(0, 7)
    totals.set(month, (totals.get(month) || 0) + 1)
  }
  return [...totals.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([value, total]) => ({ value, total }))
}

function safeHttpsUrl(value) {
  const url = String(value || '').trim()
  return /^https:\/\//i.test(url) ? url : ''
}

function topicIdsOf(settings) {
  return Array.isArray(settings.topicIds) ? settings.topicIds.map(Number).filter(Boolean) : []
}

/** Ajustes del módulo para el panel. */
export async function getNewsAdminSettings() {
  const [settings, usage] = await Promise.all([readNewsSettings(), countNewsByCategory()])
  return {
    whatsappChannelUrl: safeHttpsUrl(settings.whatsappChannelUrl),
    topicIds: topicIdsOf(settings).map(String),
    usage,
  }
}

export async function updateNewsAdminSettings(payload) {
  const settings = await readNewsSettings()
  if (payload.whatsappChannelUrl !== undefined) {
    const raw = String(payload.whatsappChannelUrl).trim()
    const url = safeHttpsUrl(raw)
    if (raw && !url) throw new AppError('El enlace tiene que empezar con https://', 400)
    settings.whatsappChannelUrl = url
  }
  if (payload.topicIds !== undefined) {
    settings.topicIds = [...new Set(payload.topicIds.map(Number))].slice(0, MAX_TOPICS)
  }
  await writeNewsSettings(settings)
  return getNewsAdminSettings()
}

/** Lecturas por nota de los últimos 30 días; `since` avisa si el registro empezó después. */
export async function getRecentViews() {
  const since = argentinaDay(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000))
  const { byNews, firstDay } = await findViewsSince(since)
  return {
    since: firstDay && firstDay > since ? firstDay : since,
    byNews: Object.fromEntries(byNews.map((row) => [String(row.news_id), Number(row.views)])),
  }
}

export async function getNewsOverview() {
  const [featured, mostRead, dates, categories, settings] = await Promise.all([
    findFeatured(),
    findMostRead(),
    findPublishedDates(),
    findUsedCategories(),
    readNewsSettings(),
  ])
  const principals = categories.filter((row) => row.kind === 'principal')
  // Los temas elegidos en el panel, en su orden; si no se eligió ninguno, las categorías principales.
  const byId = new Map(categories.map((row) => [Number(row.id), row]))
  const chosen = topicIdsOf(settings).map((id) => byId.get(id)).filter(Boolean)
  const candidates = chosen.length ? chosen : principals
  const latest = await Promise.all(candidates.map((row) => findLatestWithPhoto(row.id)))
  const topics = candidates
    .map((row, i) => ({ row, news: latest[i] }))
    .filter((topic) => topic.news)
    .slice(0, MAX_TOPICS)
    .map(({ row, news }) => ({ name: row.name, slug: row.slug, latest: toCard(news) }))

  return {
    total: dates.length,
    featured: featured.map(toCard),
    mostRead: mostRead.map(toCard),
    archive: buildArchive(dates),
    categories: categories.map((row) => ({
      name: row.name,
      slug: row.slug,
      principal: row.kind === 'principal',
      chip: row.kind === 'principal' && Boolean(Number(row.show_on_home)),
      total: Number(row.total),
    })),
    topics,
    whatsappChannelUrl: safeHttpsUrl(settings.whatsappChannelUrl),
  }
}

const MORE_COUNT = 3
const RELATED_COUNT = 3

/** Lo que acompaña a una nota: anterior y siguiente, misma categoría y relacionadas, sin repetir. */
export async function getNewsContext(item) {
  const newsId = Number(item.id)
  const categoryId = item.categoryId ? Number(item.categoryId) : null
  const row = { id: newsId, published_at: new Date(item.publishedAt) }
  const manualIds = item.relatedIds.map(Number).filter((id) => id > 0 && id !== newsId)

  const [previous, next, manual, settings] = await Promise.all([
    findNeighbor(row, false),
    findNeighbor(row, true),
    findPublicByIds(manualIds.slice(0, RELATED_COUNT)),
    readNewsSettings(),
  ])
  const used = [newsId, ...[previous, next, ...manual].filter(Boolean).map((n) => n.id)]
  const more = categoryId
    ? (await findFeed({ filters: { mainCategoryId: categoryId, excludeIds: used }, limit: MORE_COUNT })).rows
    : []
  const missing = RELATED_COUNT - manual.length
  const automatic = missing
    ? await findRelated({
        newsId,
        categoryId,
        excludeIds: [...used, ...more.map((n) => n.id)],
        limit: missing,
      })
    : []

  return {
    previous: previous ? toCard(previous) : null,
    next: next ? toCard(next) : null,
    more: more.map(toCard),
    related: [...manual, ...automatic].map(toCard),
    whatsappChannelUrl: safeHttpsUrl(settings.whatsappChannelUrl),
  }
}
