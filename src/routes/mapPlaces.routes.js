import { Router } from 'express'
import { param } from 'express-validator'
import {
  deleteMapCategoryCtl,
  deleteMapPlaceCtl,
  getMapAdmin,
  getMapPlace,
  getMapPublic,
  postMapCategory,
  postMapPlace,
  putMapCategory,
  putMapCategoryOrder,
  putMapPlace,
  putMapPlaceVisible,
} from '../controllers/mapPlaces.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()
const staff = [authenticate, requireStaff]
const byId = [...staff, param('id').isInt({ min: 1 }), validate]

router.get('/', getMapPublic)
router.get('/admin', staff, getMapAdmin)
router.post('/', staff, postMapPlace)
router.post('/categories', staff, postMapCategory)
router.put('/categories/order', staff, putMapCategoryOrder)
router.put('/categories/:id', byId, putMapCategory)
router.delete('/categories/:id', byId, deleteMapCategoryCtl)
router.put('/:id/visible', byId, putMapPlaceVisible)
router.put('/:id', byId, putMapPlace)
router.delete('/:id', byId, deleteMapPlaceCtl)
router.get('/:slug', getMapPlace)

export default router
