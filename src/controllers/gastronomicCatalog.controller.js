import { asyncHandler } from '../utils/asyncHandler.js'
import { getGastronomicCatalogContent } from '../services/gastronomicCatalog.service.js'

export const getGastronomicCatalogCtrl = asyncHandler(async (_req, res) => {
  res.json({ ok: true, content: await getGastronomicCatalogContent() })
})
