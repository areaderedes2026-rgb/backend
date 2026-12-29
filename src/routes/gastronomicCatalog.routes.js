import { Router } from 'express'
import { getGastronomicCatalogCtrl } from '../controllers/gastronomicCatalog.controller.js'

const router = Router()

// Los locales se cargan de a uno, en `/locales` (venues.routes.js).
router.get('/', getGastronomicCatalogCtrl)

export default router
