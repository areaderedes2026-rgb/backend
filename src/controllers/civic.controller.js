import * as civic from '../services/civic.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { uploadNewsImageBuffer } from '../utils/fileStorage.js'

/** Responde `{ ok: true, ...datos }`. */
const send = (task, status = 200) => asyncHandler(async (req, res) => res.status(status).json({ ok: true, ...(await task(req)) }))

export const getHome = send((req) => civic.getPublicCivicHome(req))
export const getPolls = send((req) => civic.getPublicPolls(req))
export const getReport = send(async (req) => ({ report: await civic.trackReport(req.params.code) }))
export const postReport = send((req) => civic.submitReport(req), 201)

export const postVote = asyncHandler(async (req, res) => {
  const { repeated, poll } = await civic.votePoll(req)
  if (repeated) res.status(409).json({ ok: false, error: 'Ya habías votado en esta encuesta.', poll })
  else res.status(200).json({ ok: true, poll })
})

export const postPhoto = asyncHandler(async (req, res) => {
  if (!req.file?.buffer) {
    res.status(400).json({ ok: false, error: 'No se recibió ninguna foto.' })
    return
  }
  res.status(201).json({ ok: true, url: await uploadNewsImageBuffer(req.file.buffer, { kind: 'gallery' }) })
})

export const adminReports = asyncHandler(async (req, res) => {
  const { status, categorySlug, neighborhoodId, format } = req.query
  const filters = { status, categorySlug, neighborhoodId }
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="reportes.csv"')
    res.send(await civic.reportsCsv(filters))
    return
  }
  res.json({ ok: true, reports: await civic.adminListReports(filters) })
})
export const adminReport = send(async (req) => ({ report: await civic.adminGetReport(req.params.id) }))
export const patchReport = send((req) => civic.adminUpdateReport(req.params.id, req.body))
export const removeReport = send((req) => civic.adminDeleteReport(req.params.id))
export const adminNewCount = send(() => civic.adminNewCount())

export const adminCategories = send(async () => ({ categories: await civic.adminCategories() }))
export const postCategory = send(async (req) => ({ category: await civic.adminCreateCategory(req.body) }), 201)
export const putCategory = send(async (req) => ({ category: await civic.adminUpdateCategory(req.params.slug, req.body) }))
export const removeCategory = send((req) => civic.adminDeleteCategory(req.params.slug))
export const orderCategories = send(async (req) => ({ categories: await civic.adminOrderCategories(req.body?.ids) }))

export const adminPolls = send(async () => ({ polls: await civic.adminListPolls() }))
export const postPoll = send(async (req) => ({ poll: await civic.adminCreatePoll(req.body) }), 201)
export const putPoll = send(async (req) => ({ poll: await civic.adminUpdatePoll(req.params.id, req.body) }))
export const removePoll = send((req) => civic.adminDeletePoll(req.params.id))
