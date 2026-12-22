import {
  createStoryGroupRow,
  deleteStoryGroupRow,
  ensureNewsStoryTables,
  findNewsByCategoryIds,
  findNewsByIdsOrdered,
  findRecentNewsByPrincipal,
  findStoryGroupById,
  listStoryFilters,
  listStoryGroups,
  listStoryItemIds,
  reorderStoryGroups,
  replaceStoryFilters,
  replaceStoryItems,
  updateStoryGroupRow,
} from '../models/newsStory.model.js'
import { argentinaDay } from '../models/newsPublic.model.js'
import { AppError } from '../utils/AppError.js'

function clipTitle(value) {
  return String(value || '')
    .trim()
    .slice(0, 12)
}

function asBool(value, fallback = true) {
  if (value === undefined || value === null || value === '') return fallback
  return value === true || value === 1 || value === '1' || value === 'true'
}

function mapNewsLite(row) {
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    imageUrl: row.image_url || null,
    category: row.category_name || '',
    categoryId: row.category_id != null ? String(row.category_id) : null,
  }
}

/** Columna DATE a "AAAA-MM-DD": el driver la entrega como medianoche local. */
function dayOf(value) {
  if (!value) return null
  const d = new Date(value)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

function isGroupCurrent(row) {
  if (!Number(row.is_active)) return false
  const today = argentinaDay()
  const start = dayOf(row.starts_at)
  const end = dayOf(row.ends_at)
  return !(start && today < start) && !(end && today > end)
}

async function resolveGroupItems(row) {
  const limit = Math.min(5, Math.max(3, Number(row.item_count) || 5))
  if (row.type === 'manual') {
    const ordered = await listStoryItemIds(row.id)
    const news = await findNewsByIdsOrdered(ordered.map((x) => x.news_id))
    return news.slice(0, limit).map(mapNewsLite)
  }
  const filters = await listStoryFilters(row.id)
  const news = await findNewsByCategoryIds(filters, limit)
  return news.map(mapNewsLite)
}

export async function mapStoryGroup(row, { includeItems = true } = {}) {
  const categoryIds = await listStoryFilters(row.id)
  const itemRows = await listStoryItemIds(row.id)
  const items = includeItems ? await resolveGroupItems(row) : []
  const cover = row.cover_image_url || items[0]?.imageUrl || null
  return {
    id: String(row.id),
    title: row.title,
    name: row.title,
    coverImageUrl: row.cover_image_url || null,
    coverUrl: cover,
    type: row.type,
    itemCount: Number(row.item_count) || 5,
    isActive: Boolean(Number(row.is_active)),
    startsAt: dayOf(row.starts_at),
    endsAt: dayOf(row.ends_at),
    isCurrent: isGroupCurrent(row),
    sortOrder: Number(row.sort_order) || 0,
    categoryIds: categoryIds.map(String),
    newsIds: itemRows.map((x) => String(x.news_id)),
    items,
    latest: items[0] || null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  }
}

export async function getStoryGroupsAdmin() {
  await ensureNewsStoryTables()
  const rows = await listStoryGroups()
  const out = []
  for (const row of rows) {
    out.push(await mapStoryGroup(row, { includeItems: true }))
  }
  return out
}

export async function getPublicStoryGroups() {
  await ensureNewsStoryTables()
  const rows = await listStoryGroups()
  const active = []
  for (const row of rows) {
    if (!isGroupCurrent(row)) continue
    const mapped = await mapStoryGroup(row, { includeItems: true })
    if (!mapped.items.length) continue
    active.push(mapped)
    if (active.length >= 8) break
  }
  if (active.length) return active

  const fallback = await findRecentNewsByPrincipal(5)
  return fallback.slice(0, 8).map((g) => ({
    id: `cat-${g.category.id}`,
    title: g.category.name,
    name: g.category.name,
    coverUrl: g.items[0]?.image_url || null,
    coverImageUrl: null,
    type: 'auto',
    items: g.items.map(mapNewsLite),
    latest: mapNewsLite(g.items[0]),
    fallback: true,
  }))
}

function parsePayload(payload) {
  const title = clipTitle(payload.title)
  if (!title) throw new AppError('El título es obligatorio (máximo 12 caracteres).', 400)
  const itemCount = Math.min(5, Math.max(3, Number(payload.itemCount) || 5))
  const type = payload.type === 'manual' ? 'manual' : 'auto'
  if (payload.startsAt && payload.endsAt && payload.startsAt > payload.endsAt) {
    throw new AppError('La fecha de fin es anterior a la de inicio.', 400)
  }
  return {
    title,
    coverImageUrl: payload.coverImageUrl ? String(payload.coverImageUrl).trim() : null,
    type,
    itemCount,
    isActive: asBool(payload.isActive, true),
    startsAt: payload.startsAt || null,
    endsAt: payload.endsAt || null,
    sortOrder: Number(payload.sortOrder) || 0,
    categoryIds: Array.isArray(payload.categoryIds) ? payload.categoryIds : [],
    newsIds: Array.isArray(payload.newsIds) ? payload.newsIds : [],
  }
}

export async function createStoryGroup(payload) {
  const groups = await listStoryGroups()
  const last = Math.max(0, ...groups.map((g) => Number(g.sort_order) || 0))
  const data = parsePayload({ ...payload, sortOrder: last + 10 })
  const row = await createStoryGroupRow(data)
  await replaceStoryFilters(row.id, data.categoryIds)
  await replaceStoryItems(row.id, data.newsIds)
  return mapStoryGroup(await findStoryGroupById(row.id))
}

export async function updateStoryGroup(id, payload) {
  const existing = await findStoryGroupById(Number(id))
  if (!existing) throw new AppError('Grupo de historias no encontrado.', 404)
  const current = await mapStoryGroup(existing, { includeItems: false })
  const data = parsePayload({ ...current, ...payload })
  await updateStoryGroupRow(existing.id, data)
  if (payload.categoryIds !== undefined) await replaceStoryFilters(existing.id, data.categoryIds)
  if (payload.newsIds !== undefined) await replaceStoryItems(existing.id, data.newsIds)
  return mapStoryGroup(await findStoryGroupById(existing.id))
}

export async function removeStoryGroup(id) {
  const ok = await deleteStoryGroupRow(Number(id))
  if (!ok) throw new AppError('Grupo de historias no encontrado.', 404)
}

export async function reorderStoryGroupList(ids) {
  if (!Array.isArray(ids) || !ids.length) return getStoryGroupsAdmin()
  await reorderStoryGroups(ids)
  return getStoryGroupsAdmin()
}
