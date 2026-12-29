import { asyncHandler } from '../utils/asyncHandler.js'
import { getLodgingCatalogContent } from '../services/lodgingCatalog.service.js'

export const getLodgingCatalogCtrl = asyncHandler(async (_req, res) => {
  res.json({ ok: true, content: await getLodgingCatalogContent() })
})
