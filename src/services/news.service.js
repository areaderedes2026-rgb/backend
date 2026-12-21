import {
  findAllNews,
  findNewsByIdOrSlug,
  findNewsById,
  createNews,
  updateNews,
  deleteNews,
  clearOtherFeatured,
  slugExists,
  findGalleryUrlsByNewsId,
  deleteGalleryByNewsId,
  insertGalleryImages,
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
import { mapNewsRow } from '../utils/mapNews.js'
import { findTagsByNewsIds } from '../models/newsTag.model.js'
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

async function mapNewsWithMedia(row) {
  if (!row) return null
  const gallery = await findGalleryUrlsByNewsId(row.id)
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
    if (typeof u !== 'string' || !u.trim()) continue
    const t = u.trim()
    if (seen.has(t)) continue
    seen.add(t)
    out.push(t)
    if (out.length >= MAX_GALLERY) break
  }
  return out
}

export async function getAllNewsMapped() {
  const rows = await findAllNews()
  const tagMap = await findTagsByNewsIds(rows.map((row) => row.id))
  return rows.map((row) => mapNewsRow(row, [], [], tagMap.get(Number(row.id)) || []))
}

export async function getOneNews(idOrSlug) {
  const row = await findNewsByIdOrSlug(idOrSlug)
  if (!row) return null
  return mapNewsWithMedia(row)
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
  if (!summary || !body) {
    throw new AppError('Resumen y cuerpo son obligatorios.', 400)
  }

  const publishedAt = payload.publishedAt
    ? new Date(payload.publishedAt)
    : new Date()
  if (Number.isNaN(publishedAt.getTime())) {
    throw new AppError('Fecha de publicación inválida.', 400)
  }

  const categoryId = await resolveCategoryIdOrDefault(payload)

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
  })

  const gallery = normalizeGalleryUrls(payload.galleryUrls)
  if (gallery.length) {
    await insertGalleryImages(row.id, gallery)
  }
  const attachments = normalizeAttachments(payload.attachments)
  if (attachments.length) {
    await persistNewsAttachments(row.id, attachments)
  }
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
  if (payload.imageUrl !== undefined) {
    const nextCover = payload.imageUrl
    const prevCover = existing.image_url
    if (prevCover && prevCover !== nextCover) {
      await deleteManagedFileByUrl(prevCover)
    }
    data.imageUrl = nextCover
  }
  if (payload.publishedAt !== undefined) {
    const d = new Date(payload.publishedAt)
    if (Number.isNaN(d.getTime())) {
      throw new AppError('Fecha de publicación inválida.', 400)
    }
    data.publishedAt = d
  }
  if (payload.slug !== undefined) {
    const s = String(payload.slug).trim()
    if (s && (await slugExists(s, Number(id)))) {
      throw new AppError('Ya existe otra noticia con ese slug.', 409)
    }
    data.slug = s || existing.slug
  }
  if (payload.featured !== undefined || payload.isFeatured !== undefined) {
    data.isFeatured = asBool(payload.featured ?? payload.isFeatured) ? 1 : 0
  }

  const row = await updateNews(Number(id), data, updatedBy ?? null)
  if (data.isFeatured === 1 && row) {
    await clearOtherFeatured(row.id)
  }

  if (payload.galleryUrls !== undefined) {
    const prev = await findGalleryUrlsByNewsId(Number(id))
    const next = normalizeGalleryUrls(payload.galleryUrls)
    const removed = prev.filter((u) => !next.includes(u))
    await deleteManagedFilesByUrls(removed)
    await deleteGalleryByNewsId(Number(id))
    await insertGalleryImages(Number(id), next)
  }

  if (payload.attachments !== undefined) {
    await persistNewsAttachments(Number(id), normalizeAttachments(payload.attachments))
  }

  return mapNewsWithMedia(row)
}

export async function recordNewsInteraction(idOrSlug, type, channel = null) {
  const row = await findNewsByIdOrSlug(idOrSlug)
  if (!row) return null
  if (type === 'view') {
    await recordNewsView(row.id)
  } else if (type === 'share' && channel) {
    await recordNewsShare(row.id, channel)
  }
  const fresh = await findNewsById(row.id)
  return mapNewsWithMedia(fresh)
}

export async function getNewsStatsDashboard() {
  return getNewsStatsOverview()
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
