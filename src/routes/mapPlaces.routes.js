import { Router } from 'express'
import { body, param } from 'express-validator'
import {
  deleteMapPlaceCtl,
  getMapAdmin,
  getMapPlace,
  getMapPublic,
  postMapPlace,
  putMapCategory,
  putMapPlace,
} from '../controllers/mapPlaces.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()

router.get('/', getMapPublic)
router.get('/admin', authenticate, requireStaff, getMapAdmin)
router.post('/', authenticate, requireStaff, [body('name').trim().notEmpty(), validate], postMapPlace)
router.put(
  '/categories/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  putMapCategory,
)
router.put(
  '/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  putMapPlace,
)
router.delete(
  '/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  deleteMapPlaceCtl,
)
router.get('/:slug', getMapPlace)

export default router
