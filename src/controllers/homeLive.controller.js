import { asyncHandler } from '../utils/asyncHandler.js'
import { getHomeLiveContent, saveHomeLiveContent } from '../services/homeLive.service.js'

export const getHomeLive = asyncHandler(async (req, res) => {
  const content = await getHomeLiveContent()
  res.status(200).json({ ok: true, content })
})

export const putHomeLive = asyncHandler(async (req, res) => {
  const content = await saveHomeLiveContent(req.body || {})
  res.status(200).json({ ok: true, content })
})
