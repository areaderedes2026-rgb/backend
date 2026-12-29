import { Router } from 'express'
import { getLodgingCatalogCtrl } from '../controllers/lodgingCatalog.controller.js'

const router = Router()

// Los locales se cargan de a uno, en `/locales` (venues.routes.js).
router.get('/', getLodgingCatalogCtrl)

export default router
