import { Router } from 'express'
import { param } from 'express-validator'
import {
  deleteWork,
  deleteWorkProgress,
  getAdminWorkById,
  getPublicWorkBySlug,
  listAdminWorks,
  listHomeWorks,
  listPublicWorks,
  listWorksByNeighborhood,
  postWork,
  postWorkProgress,
  putWork,
  putWorkProgress,
  putWorkVisible,
} from '../controllers/works.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()
const staff = [authenticate, requireStaff]
const byId = [...staff, param('id').isInt({ min: 1 }), validate]
const byUpdate = [...staff, param('id').isInt({ min: 1 }), param('updateId').isInt({ min: 1 }), validate]

router.get('/', listPublicWorks)
router.get('/home', listHomeWorks)
router.get('/neighborhood/:neighborhoodId', listWorksByNeighborhood)
router.get('/admin', staff, listAdminWorks)
router.get('/admin/:id', byId, getAdminWorkById)
router.post('/', staff, postWork)
router.put('/:id', byId, putWork)
router.put('/:id/visible', byId, putWorkVisible)
router.delete('/:id', byId, deleteWork)
router.post('/:id/progress', byId, postWorkProgress)
router.put('/:id/progress/:updateId', byUpdate, putWorkProgress)
router.delete('/:id/progress/:updateId', byUpdate, deleteWorkProgress)
router.get('/:slug', [param('slug').trim().notEmpty().isLength({ max: 240 }), validate], getPublicWorkBySlug)

export default router
