import { asyncHandler } from '../utils/asyncHandler.js'
import {
  getAdminNewsList,
  getAllNewsMapped,
  getOneNews,
  createNewsRecord,
  updateNewsRecord,
  removeNews,
  recordNewsInteraction,
  getNewsStatsDashboard,
  getNewsSitemapXml,
} from '../services/news.service.js'
import {
  getNewsAdminSettings,
  getNewsContext,
  getNewsFeed,
  getNewsOverview,
  updateNewsAdminSettings,
} from '../services/newsPublic.service.js'
import { AppError } from '../utils/AppError.js'

function isStaff(req) {
  return req.user && (req.user.role === 'admin' || req.user.role === 'editor')
}

export const listNews = asyncHandler(async (req, res) => {
  const includeUnpublished =
    isStaff(req) && (req.query.all === '1' || req.query.scope === 'admin')
  const items = await getAllNewsMapped({ includeUnpublished })
  res.status(200).json(items)
})

export const listNewsFeed = asyncHandler(async (req, res) => {
  res.status(200).json(await getNewsFeed(req.query))
})

export const listNewsOverview = asyncHandler(async (_req, res) => {
  res.status(200).json(await getNewsOverview())
})

export const getNews = asyncHandler(async (req, res) => {
  const item = await getOneNews(req.params.idOrSlug, { includeUnpublished: isStaff(req) })
  if (!item) {
    throw new AppError('Noticia no encontrada.', 404)
  }
  res.status(200).json(item)
})

export const getNewsDetailContext = asyncHandler(async (req, res) => {
  const item = await getOneNews(req.params.idOrSlug, { includeUnpublished: isStaff(req) })
  if (!item) {
    throw new AppError('Noticia no encontrada.', 404)
  }
  res.status(200).json(await getNewsContext(item))
})

export const getNewsSitemap = asyncHandler(async (req, res) => {
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https'
  const host = req.get('x-forwarded-host') || req.get('host') || ''
  const site =
    process.env.PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    (host ? `${proto}://${host}` : 'https://www.trancas.gob.ar')
  const xml = await getNewsSitemapXml(site)
  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=600')
  res.status(200).send(xml)
})

export const listAdminNews = asyncHandler(async (req, res) => {
  res.status(200).json({ items: await getAdminNewsList(req.query.q) })
})

export const getNewsSettings = asyncHandler(async (_req, res) => {
  res.status(200).json(await getNewsAdminSettings())
})

export const putNewsSettings = asyncHandler(async (req, res) => {
  res.status(200).json(await updateNewsAdminSettings(req.body))
})

export const postNews = asyncHandler(async (req, res) => {
  const item = await createNewsRecord(req.body, req.user.id)
  res.status(201).json(item)
})

export const putNews = asyncHandler(async (req, res) => {
  const item = await updateNewsRecord(req.params.id, req.body, req.user?.id ?? null)
  if (!item) {
    throw new AppError('Noticia no encontrada.', 404)
  }
  res.status(200).json(item)
})

export const deleteNews = asyncHandler(async (req, res) => {
  const ok = await removeNews(req.params.id)
  if (!ok) {
    throw new AppError('Noticia no encontrada.', 404)
  }
  res.status(200).json({ ok: true, message: 'Noticia eliminada.' })
})

export const postNewsInteraction = asyncHandler(async (req, res) => {
  const { type, channel } = req.body || {}
  const item = await recordNewsInteraction(req.params.idOrSlug, type, channel)
  if (!item) {
    throw new AppError('Noticia no encontrada.', 404)
  }
  res.status(200).json({ ok: true, stats: item.stats })
})

export const getNewsStats = asyncHandler(async (_req, res) => {
  const data = await getNewsStatsDashboard()
  res.status(200).json(data)
})
