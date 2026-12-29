import { Router } from 'express'
import {
  deleteTourismPlace,
  getTourismPlace,
  listTourismPlaces,
  listTourismPlacesAdminCtrl,
  postTourismPlace,
  putTourismPlace,
  putTourismPlacesOrder,
  putTourismPlaceVisible,
} from '../controllers/tourismPlace.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'

const router = Router()
const staff = [authenticate, requireStaff]

router.get('/', listTourismPlaces)
router.get('/admin/list', staff, listTourismPlacesAdminCtrl)
router.get('/:slug', getTourismPlace)
router.post('/', staff, postTourismPlace)
router.put('/order', staff, putTourismPlacesOrder)
router.put('/id/:id', staff, putTourismPlace)
router.put('/id/:id/visible', staff, putTourismPlaceVisible)
router.delete('/id/:id', staff, deleteTourismPlace)

export default router
