import { asyncHandler } from '../utils/asyncHandler.js'
import { uploadNewsImageBuffer } from '../utils/fileStorage.js'
import {
  adminCategories,
  adminCreatePoll,
  adminGetReport,
  adminListPolls,
  adminListReports,
  adminNewCount,
  adminPatchReport,
  adminSaveCategory,
  adminUpdatePoll,
  getPublicCivicHome,
  getPublicPollsArchive,
  reportsToCsv,
  submitReport,
  trackReport,
  votePoll,
} from '../services/civic.service.js'

export const getCivicHomeCtrl = asyncHandler(async (_req, res) => {
  const data = await getPublicCivicHome()
  res.status(200).json({ ok: true, ...data })
})

export const getCivicPollsCtrl = asyncHandler(async (_req, res) => {
  const data = await getPublicPollsArchive()
  res.status(200).json({ ok: true, ...data })
})

export const postCivicReportCtrl = asyncHandler(async (req, res) => {
  const data = await submitReport(req)
  res.status(201).json({ ok: true, ...data })
})

export const getCivicReportCtrl = asyncHandler(async (req, res) => {
  const report = await trackReport(req.params.code)
  res.status(200).json({ ok: true, report })
})

export const postCivicVoteCtrl = asyncHandler(async (req, res) => {
  const poll = await votePoll(req)
  res.status(200).json({ ok: true, poll })
})

export const postCivicPhotoCtrl = asyncHandler(async (req, res) => {
  const file = req.file
  if (!file?.buffer) {
    res.status(400).json({ ok: false, error: 'No se recibió ninguna foto.' })
    return
  }
  if (file.size > 3.5 * 1024 * 1024) {
    res.status(400).json({ ok: false, error: 'La foto supera el peso permitido (3,5 MB).' })
    return
  }
  const url = await uploadNewsImageBuffer(file.buffer, { kind: 'gallery' })
  res.status(201).json({ ok: true, url })
})

export const adminReportsCtrl = asyncHandler(async (req, res) => {
  const reports = await adminListReports({
    status: req.query.status,
    categorySlug: req.query.categorySlug,
    neighborhoodId: req.query.neighborhoodId,
    from: req.query.from,
    to: req.query.to,
  })
  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="reportes-ciudadanos.csv"')
    res.status(200).send(reportsToCsv(reports))
    return
  }
  res.status(200).json({ ok: true, reports })
})

export const adminReportCtrl = asyncHandler(async (req, res) => {
  const report = await adminGetReport(req.params.id)
  res.status(200).json({ ok: true, report })
})

export const patchAdminReportCtrl = asyncHandler(async (req, res) => {
  const data = await adminPatchReport(req.params.id, req.body || {})
  res.status(200).json({ ok: true, ...data })
})

export const adminCategoriesCtrl = asyncHandler(async (_req, res) => {
  const categories = await adminCategories()
  res.status(200).json({ ok: true, categories })
})

export const putAdminCategoryCtrl = asyncHandler(async (req, res) => {
  const category = await adminSaveCategory(req.body || {})
  res.status(200).json({ ok: true, category })
})

export const adminPollsCtrl = asyncHandler(async (_req, res) => {
  const polls = await adminListPolls()
  res.status(200).json({ ok: true, polls })
})

export const postAdminPollCtrl = asyncHandler(async (req, res) => {
  const poll = await adminCreatePoll(req.body || {})
  res.status(201).json({ ok: true, poll })
})

export const putAdminPollCtrl = asyncHandler(async (req, res) => {
  const poll = await adminUpdatePoll(req.params.id, req.body || {})
  res.status(200).json({ ok: true, poll })
})

export const adminNewCountCtrl = asyncHandler(async (_req, res) => {
  const data = await adminNewCount()
  res.status(200).json({ ok: true, ...data })
})
