import { Router } from 'express'
import { getHomeLive, putHomeLive } from '../controllers/homeLive.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'

const router = Router()

router.get('/', getHomeLive)
router.put('/', authenticate, requireStaff, putHomeLive)

export default router
