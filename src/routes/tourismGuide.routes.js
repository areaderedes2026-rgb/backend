import { Router } from 'express'
import { getTourismGuideCtrl, putTourismGuideCtrl } from '../controllers/tourismGuide.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'

const router = Router()
router.get('/', getTourismGuideCtrl)
router.put('/', authenticate, requireStaff, putTourismGuideCtrl)
export default router
