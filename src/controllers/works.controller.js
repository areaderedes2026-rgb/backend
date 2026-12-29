import {
  createWork,
  getAdminWork,
  getAdminWorks,
  getHomeWorks,
  getPublicWork,
  getPublicWorks,
  getWorksForNeighborhood,
  removeProgress,
  removeWork,
  saveProgress,
  showWork,
  updateWork,
} from '../services/works.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'

const items = (read) =>
  asyncHandler(async (req, res) => {
    res.status(200).json({ ok: true, items: await read(req) })
  })

const item = (run, status = 200) =>
  asyncHandler(async (req, res) => {
    res.status(status).json({ ok: true, item: await run(req) })
  })

export const listPublicWorks = items(() => getPublicWorks())
export const listHomeWorks = items(() => getHomeWorks())
export const listWorksByNeighborhood = items((req) => getWorksForNeighborhood(req.params.neighborhoodId))
export const listAdminWorks = items(() => getAdminWorks())

export const getPublicWorkBySlug = item((req) => getPublicWork(req.params.slug))
export const getAdminWorkById = item((req) => getAdminWork(req.params.id))
export const postWork = item((req) => createWork(req.body), 201)
export const putWork = item((req) => updateWork(req.params.id, req.body))
export const putWorkVisible = item((req) => showWork(req.params.id, req.body?.isVisible))
export const postWorkProgress = item((req) => saveProgress(req.params.id, null, req.body))
export const putWorkProgress = item((req) => saveProgress(req.params.id, req.params.updateId, req.body))
export const deleteWorkProgress = item((req) => removeProgress(req.params.id, req.params.updateId))

export const deleteWork = asyncHandler(async (req, res) => {
  await removeWork(req.params.id)
  res.status(200).json({ ok: true })
})
