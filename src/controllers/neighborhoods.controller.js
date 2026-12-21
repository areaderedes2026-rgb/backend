import { asyncHandler } from '../utils/asyncHandler.js'
import {
  getNeighborhoodsContent,
  saveNeighborhoodsContent,
} from '../services/neighborhoods.service.js'

export const getNeighborhoods = asyncHandler(async (_req, res) => {
  const content = await getNeighborhoodsContent()
  res.status(200).json({ ok: true, content })
})

export const putNeighborhoods = asyncHandler(async (req, res) => {
  const content = await saveNeighborhoodsContent(req.body || {})
  res.status(200).json({ ok: true, content })
})
