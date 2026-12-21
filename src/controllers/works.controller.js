import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createWork,
  createWorkProgress,
  getAdminWork,
  getAdminWorks,
  getHomeWorks,
  getPublicWork,
  getPublicWorks,
  getWorksForNeighborhood,
  removeWork,
  updateWork,
} from '../services/works.service.js'

export const listPublicWorks = asyncHandler(async (_req, res) => {
  const items = await getPublicWorks()
  res.status(200).json({ ok: true, items })
})

export const listHomeWorks = asyncHandler(async (_req, res) => {
  const items = await getHomeWorks()
  res.status(200).json({ ok: true, items })
})

export const getPublicWorkBySlug = asyncHandler(async (req, res) => {
  const item = await getPublicWork(req.params.slug)
  res.status(200).json({ ok: true, item })
})

export const listWorksByNeighborhood = asyncHandler(async (req, res) => {
  const items = await getWorksForNeighborhood(req.params.neighborhoodId)
  res.status(200).json({ ok: true, items })
})

export const listAdminWorks = asyncHandler(async (_req, res) => {
  const items = await getAdminWorks()
  res.status(200).json({ ok: true, items })
})

export const getAdminWorkById = asyncHandler(async (req, res) => {
  const item = await getAdminWork(req.params.id)
  res.status(200).json({ ok: true, item })
})

export const postWork = asyncHandler(async (req, res) => {
  const item = await createWork(req.body)
  res.status(201).json({ ok: true, item })
})

export const putWork = asyncHandler(async (req, res) => {
  const item = await updateWork(req.params.id, req.body)
  res.status(200).json({ ok: true, item })
})

export const deleteWork = asyncHandler(async (req, res) => {
  await removeWork(req.params.id)
  res.status(200).json({ ok: true })
})

export const postWorkProgress = asyncHandler(async (req, res) => {
  const item = await createWorkProgress(req.params.id, req.body)
  res.status(200).json({ ok: true, item })
})
