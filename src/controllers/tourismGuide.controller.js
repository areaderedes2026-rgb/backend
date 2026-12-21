import { asyncHandler } from '../utils/asyncHandler.js'
import { getTourismGuidePublic, saveTourismGuide } from '../services/tourismGuide.service.js'

export const getTourismGuideCtrl = asyncHandler(async (_req, res) => {
  const content = await getTourismGuidePublic()
  res.status(200).json({ ok: true, content })
})

export const putTourismGuideCtrl = asyncHandler(async (req, res) => {
  const content = await saveTourismGuide(req.body || {})
  res.status(200).json({ ok: true, content })
})
