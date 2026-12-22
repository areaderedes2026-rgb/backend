import {
  findAllNews,
  findNewsByIdOrSlug,
  listNewsForAdmin,
  findNewsById,
  createNews,
  updateNews,
  deleteNews,
  enforceFeaturedLimit,
  slugExists,
  findGalleryUrlsByNewsId,
  findGalleryByNewsId,
  deleteGalleryByNewsId,
  insertGalleryImages,
  listPublishedForSitemap,
  recordNewsUseful,
  findAttachmentsByNewsId,
  deleteAttachmentsByNewsId,
  insertNewsAttachments,
  ensureNewsStats,
  recordNewsView,
  recordNewsShare,
  getNewsStatsOverview,
  listNewsForTaxonomy,
  setNewsCategoryId,
} from '../models/news.model.js'
import {
  findCategoryById,
  findCategoryBySlug,
  findCategoryByName,
  createCategoryRow,
} from '../models/category.model.js'
import { getRecentViews } from './newsPublic.service.js'
import { mapNewsRow } from '../utils/mapNews.js'
import { findTagsByNewsIds, replaceNewsTags } from '../models/newsTag.model.js'
import {
  HOME_NEWS_CATEGORY_NAMES,
  categoryNeedsGuess,
  guessNewsCategory,
} from '../utils/newsCategoryGuess.js'
import { slugify } from '../utils/slugify.js'
import { AppError } from '../utils/AppError.js'
import { assertOptimisticLock } from '../utils/concurrency.js'
import {
  deleteManagedFileByUrl,
  deleteManagedFilesByUrls,
} from '../utils/fileStorage.js'

const MAX_GALLERY = 20
const MAX_ATTACHMENTS = 3

function asBool(value) {
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  return false
}

function cleanUrl(value, maxLen = 2048) {
  const out = String(value || '').trim().slice(0, maxLen)
  if (!out) return ''
  if (out.startsWith('http://') || out.startsWith('https://')) return out
  return ''
}

function normalizeAttachments(input) {
  if (!Array.isArray(input)) return []
  const seen = new Set()
  const out = []
  for (const item of input) {
    const url = cleanUrl(item?.url)
    if (!url || seen.has(url)) continue
    seen.add(url)
    const label = String(item?.label || '').trim().slice(0, 180)
    out.push({
      label: label || 'Documento',
      url,
    })
    if (out.length >= MAX_ATTACHMENTS) break
  }
  return out
}

function isPubliclyVisible(row) {
  if (!row) return false
  const status = row.status || 'published'
  if (status === 'draft') return false
  if (status === 'scheduled') {
    const when = row.published_at ? new Date(row.published_at).getTime() : 0
    return Number.isFinite(when) && when <= Date.now()
  }
  return status === 'published'
}

function serializeRelatedIds(input) {
  if (!Array.isArray(input)) return null
  const ids = [...new Set(input.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))]
  return ids.length ? JSON.stringify(ids.slice(0, 8)) : null
}

/** Quita del contenido público los nombres de usuario del panel. */
function withoutStaffAccounts(item) {
  const publicUser = item.createdByUser ? { fullName: item.createdByUser.fullName } : null
  return { ...item, createdBy: null, createdByUser: publicUser, updatedBy: null, updatedByUser: null }
}

async function mapNewsWithMedia(row) {
  if (!row) return null
  const gallery = await findGalleryByNewsId(row.id)
  const attachments = await findAttachmentsByNewsId(row.id)
  const tagMap = await findTagsByNewsIds([row.id])
  return mapNewsRow(row, gallery, attachments, tagMap.get(Number(row.id)) || [])
}

async function persistNewsAttachments(newsId, nextItems) {
  const prev = await findAttachmentsByNewsId(newsId)
  const nextUrls = new Set(nextItems.map((item) => item.url))
  const removed = prev.map((item) => item.url).filter((u) => u && !nextUrls.has(u))
  await deleteManagedFilesByUrls(removed)
  await deleteAttachmentsByNewsId(newsId)
  await insertNewsAttachments(newsId, nextItems)
}

async function resolveCategoryIdOrDefault(payload) {
  if (payload.categoryId != null && payload.categoryId !== '') {
    const id = Number(payload.categoryId)
    if (!Number.isFinite(id) || id < 1) {
      throw new AppError('Categoría inválida.', 400)
    }
    const cat = await findCategoryById(id)
    if (!cat) throw new AppError('La categoría no existe.', 400)
    return id
  }
  const def = await findCategoryBySlug('general')
  return def ? def.id : null
}

function normalizeGalleryUrls(input) {
  if (!Array.isArray(input)) return []
  const seen = new Set()
  const out = []
  for (const u of input) {
    const item =
      typeof u === 'string'
        ? { url: u.trim(), caption: '', credit: '' }
        : {
            url: String(u?.url || u?.imageUrl || '').trim(),
            caption: String(u?.caption || '').trim().slice(0, 300),
            credit: String(u?.credit || '').trim().slice(0, 180),
          }
    if (!item.url || seen.has(item.url)) continue
    seen.add(item.url)
    out.push(item)
    if (out.length >= MAX_GALLERY) break
  }
  return out
}

function normalizeStatus(value) {
  const s = String(value || '').trim().toLowerCase()
  if (s === 'draft' || s === 'scheduled' || s === 'published') return s
  return 'published'
}

/** Con fecha futura queda programada; si la fecha ya pasó, publicada. */
function resolveStatus(status, publishedAt) {
  const wanted = normalizeStatus(status)
  if (wanted === 'draft') return 'draft'
  return new Date(publishedAt).getTime() > Date.now() ? 'scheduled' : 'published'
}

/** Un borrador puede estar incompleto; lo que ve el público, no. */
function assertPublishable({ status, summary, body }) {
  if (status === 'draft') return
  if (!String(summary || '').trim() || !String(body || '').trim()) {
    throw new AppError('Para publicar faltan la bajada o el texto. Podés guardarla como borrador.', 400)
  }
}

function normalizeTagIds(input, categoryId) {
  if (!Array.isArray(input)) return []
  const ids = input.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== Number(categoryId))
  return [...new Set(ids)].slice(0, 12)
}

function extraNewsFieldsFromPayload(payload) {
  const data = {}
  if (payload.byline !== undefined) data.byline = String(payload.byline || '').trim().slice(0, 180)
  if (payload.coverCaption !== undefined) data.coverCaption = String(payload.coverCaption || '').trim().slice(0, 300)
  if (payload.coverCredit !== undefined) data.coverCredit = String(payload.coverCredit || '').trim().slice(0, 180)
  if (payload.coverFocal !== undefined) data.coverFocal = String(payload.coverFocal || '').trim().slice(0, 40)
  if (payload.highlightText !== undefined) data.highlightText = String(payload.highlightText || '').trim()
  if (payload.seoTitle !== undefined) data.seoTitle = String(payload.seoTitle || '').trim().slice(0, 180)
  if (payload.seoDescription !== undefined) {
    data.seoDescription = String(payload.seoDescription || '').trim().slice(0, 320)
  }
  if (payload.relatedIds !== undefined) data.relatedIds = serializeRelatedIds(payload.relatedIds)
  return data
}

export async function getAllNewsMapped({ includeUnpublished = false } = {}) {
  const rows = await findAllNews({ includeUnpublished })
  const tagMap = await findTagsByNewsIds(rows.map((row) => row.id))
  const items = rows.map((row) => mapNewsRow(row, [], [], tagMap.get(Number(row.id)) || []))
  return includeUnpublished ? items : items.map(withoutStaffAccounts)
}

export async function getOneNews(idOrSlug, { includeUnpublished = false } = {}) {
  const row = await findNewsByIdOrSlug(idOrSlug)
  if (!row) return null
  if (!includeUnpublished && !isPubliclyVisible(row)) return null
  const item = await mapNewsWithMedia(row)
  return includeUnpublished ? item : withoutStaffAccounts(item)
}

export async function getNewsSitemapXml(siteOrigin) {
  const origin = String(siteOrigin || '').replace(/\/$/, '') || 'https://trancas.gob.ar'
  const rows = await listPublishedForSitemap()
  const urls = rows
    .map((row) => {
      const slug = row.slug || 'noticia'
      const loc = `${origin}/noticias/${row.id}-${slug}`
      const lastmod = new Date(row.updated_at || row.published_at || Date.now()).toISOString()
      return `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
  </url>`
    })
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/noticias</loc>
    <changefreq>daily</changefreq>
  </url>
${urls}
</urlset>`
}

/** Listado del panel, sin el cuerpo de las notas. Con `q` busca también dentro del texto. */
export async function getAdminNewsList(q = '') {
  const rows = await listNewsForAdmin(String(q).trim().slice(0, 100))
  return rows.map((row) => ({
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    summary: row.summary || '',
    imageUrl: row.image_url || null,
    category: row.category_name || '',
    categoryId: row.category_id != null ? String(row.category_id) : null,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    // Una programada cuya hora ya llegó está a la vista de todos.
    status: isPubliclyVisible(row) ? 'published' : row.status,
    featured: Boolean(Number(row.is_featured)),
    views: Number(row.views),
    shares: Number(row.shares),
    usefulYes: Number(row.useful_yes),
    usefulNo: Number(row.useful_no),
  }))
}

async function ensureUniqueSlug(base, excludeId = null) {
  let slug = base
  let n = 0
  while (await slugExists(slug, excludeId)) {
    n += 1
    slug = `${base}-${n}`
  }
  return slug
}

export async function createNewsRecord(payload, createdBy) {
  const title = String(payload.title || '').trim()
  if (!title) throw new AppError('El título es obligatorio.', 400)

  const rawSlug = payload.slug ? String(payload.slug).trim() : slugify(title)
  const slug = await ensureUniqueSlug(rawSlug || slugify(title))

  const summary = String(payload.summary ?? '').trim()
  const body = String(payload.body ?? '').trim()

  const publishedAt = payload.publishedAt
    ? new Date(payload.publishedAt)
    : new Date()
  if (Number.isNaN(publishedAt.getTime())) {
    throw new AppError('Fecha de publicación inválida.', 400)
  }

  const status = resolveStatus(payload.status, publishedAt)
  assertPublishable({ status, summary, body })
  const categoryId = await resolveCategoryIdOrDefault(payload)

  const extras = {
    ...extraNewsFieldsFromPayload(payload),
    status,
    scheduledAt: status === 'scheduled' ? publishedAt : null,
  }
  const galleryInput = payload.galleryItems ?? payload.galleryUrls

  const row = await createNews({
    slug,
    title,
    summary,
    body,
    publishedAt,
    categoryId,
    imageUrl: payload.imageUrl ?? null,
    isFeatured: asBool(payload.featured ?? payload.isFeatured),
    createdBy,
    ...extras,
  })

  const gallery = normalizeGalleryUrls(galleryInput)
  if (gallery.length) {
    await insertGalleryImages(row.id, gallery)
  }
  const attachments = normalizeAttachments(payload.attachments)
  if (attachments.length) {
    await persistNewsAttachments(row.id, attachments)
  }
  await replaceNewsTags(row.id, normalizeTagIds(payload.tagIds, categoryId))
  await ensureNewsStats(row.id)

  return mapNewsWithMedia(row)
}

export async function updateNewsRecord(id, payload, updatedBy) {
  const existing = await findNewsById(Number(id))
  if (!existing) return null
  assertOptimisticLock(
    payload?.expectedUpdatedAt,
    existing.updated_at,
    'noticia',
    Boolean(payload?.forceOverwrite),
  )

  const data = {}
  if (payload.title !== undefined) data.title = String(payload.title).trim()
  if (payload.summary !== undefined) data.summary = String(payload.summary)
  if (payload.body !== undefined) data.body = String(payload.body)
  if (payload.categoryId !== undefined) {
    data.categoryId = await resolveCategoryIdOrDefault(payload)
  }
  if (payload.imageUrl !== undefined) data.imageUrl = payload.imageUrl || null
  if (payload.publishedAt !== undefined) {
    const d = new Date(payload.publishedAt)
    if (Number.isNaN(d.getTime())) {
      throw new AppError('Fecha de publicación inválida.', 400)
    }
    data.publishedAt = d
  }
  if (payload.slug !== undefined) {
    const s = String(payload.slug).trim()
    data.slug = s ? await ensureUniqueSlug(s, Number(id)) : existing.slug
  }
  if (payload.featured !== undefined || payload.isFeatured !== undefined) {
    data.isFeatured = asBool(payload.featured ?? payload.isFeatured) ? 1 : 0
  }
  Object.assign(data, extraNewsFieldsFromPayload(payload))
  if (payload.status !== undefined || payload.publishedAt !== undefined) {
    const publishedAt = data.publishedAt ?? existing.published_at
    data.status = resolveStatus(payload.status ?? existing.status, publishedAt)
    data.scheduledAt = data.status === 'scheduled' ? publishedAt : null
  }
  assertPublishable({
    status: data.status ?? existing.status,
    summary: data.summary ?? existing.summary,
    body: data.body ?? existing.body,
  })

  const prevGallery = await findGalleryUrlsByNewsId(Number(id))
  const row = await updateNews(Number(id), data, updatedBy ?? null)
  if (data.isFeatured === 1 && row) {
    await enforceFeaturedLimit(row.id)
  }

  const galleryPayload = payload.galleryItems ?? payload.galleryUrls
  let nextGallery = prevGallery
  if (galleryPayload !== undefined) {
    const next = normalizeGalleryUrls(galleryPayload)
    nextGallery = next.map((item) => item.url)
    await deleteGalleryByNewsId(Number(id))
    await insertGalleryImages(Number(id), next)
  }
  // Se borran recién ahora y solo las que la nota ya no usa: una foto puede pasar de galería a portada.
  const inUse = new Set([row.image_url, ...nextGallery])
  const unused = [existing.image_url, ...prevGallery].filter((url) => url && !inUse.has(url))
  await deleteManagedFilesByUrls([...new Set(unused)])

  if (payload.tagIds !== undefined) {
    await replaceNewsTags(Number(id), normalizeTagIds(payload.tagIds, row.category_id))
  }

  if (payload.attachments !== undefined) {
    await persistNewsAttachments(Number(id), normalizeAttachments(payload.attachments))
  }

  return mapNewsWithMedia(row)
}

export async function recordNewsInteraction(idOrSlug, type, channel = null) {
  const row = await findNewsByIdOrSlug(idOrSlug)
  if (!isPubliclyVisible(row)) return null
  if (type === 'view') {
    await recordNewsView(row.id)
  } else if (type === 'share' && channel) {
    await recordNewsShare(row.id, channel)
  } else if (type === 'useful' || type === 'not_useful') {
    await recordNewsUseful(row.id, type === 'useful')
  }
  const fresh = await findNewsById(row.id)
  return mapNewsWithMedia(fresh)
}

export async function getNewsStatsDashboard() {
  const [overview, recent] = await Promise.all([getNewsStatsOverview(), getRecentViews()])
  return { ...overview, recent }
}

/**
 * Elimina la noticia en BD (CASCADE sobre `news_images` y `news_attachments`) y luego intenta
 * borrar en Cloudinary las URLs gestionadas. Si falla el borrado remoto,
 * la noticia ya no existe en BD; se registra el error para diagnóstico.
 */
export async function removeNews(id) {
  const nid = Number(id)
  const row = await findNewsById(nid)
  if (!row) return false

  const gallery = await findGalleryUrlsByNewsId(nid)
  const attachments = await findAttachmentsByNewsId(nid)
  const urls = new Set()
  if (row.image_url) urls.add(row.image_url)
  for (const u of gallery) {
    if (u) urls.add(u)
  }
  for (const item of attachments) {
    if (item?.url) urls.add(item.url)
  }

  const ok = await deleteNews(nid)
  if (!ok) return false

  for (const url of urls) {
    try {
      await deleteManagedFileByUrl(url)
    } catch (err) {
      console.error('[news] No se pudo borrar asset en storage:', url, err)
    }
  }
  return true
}

export async function ensureHomeNewsCategories() {
  const byName = new Map()
  for (const name of HOME_NEWS_CATEGORY_NAMES) {
    let row = await findCategoryByName(name)
    if (!row) {
      row = await createCategoryRow({
        name,
        slug: slugify(name),
        sortOrder: (HOME_NEWS_CATEGORY_NAMES.indexOf(name) + 1) * 10,
      })
    }
    byName.set(name, row)
  }

  const news = await listNewsForTaxonomy()
  const assigned = []
  for (const item of news) {
    if (!categoryNeedsGuess(item.category_name, item.category_slug)) continue
    const guess = guessNewsCategory(item.title, item.summary, item.body || '')
    if (!guess) continue
    const cat = byName.get(guess)
    if (!cat) continue
    await setNewsCategoryId(item.id, cat.id)
    assigned.push({ id: item.id, title: item.title, category: guess })
  }
  return assigned
}
