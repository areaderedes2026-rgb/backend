import { Router } from 'express'
import { getNeighborhoods, putNeighborhoods } from '../controllers/neighborhoods.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'

const router = Router()

router.get('/', getNeighborhoods)
router.put('/', authenticate, requireStaff, putNeighborhoods)

export default router
