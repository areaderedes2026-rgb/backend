import { Router } from 'express'
import { body, param } from 'express-validator'
import {
  deleteWork,
  getAdminWorkById,
  getPublicWorkBySlug,
  listAdminWorks,
  listHomeWorks,
  listPublicWorks,
  listWorksByNeighborhood,
  postWork,
  postWorkProgress,
  putWork,
} from '../controllers/works.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()

router.get('/', listPublicWorks)
router.get('/home', listHomeWorks)
router.get('/neighborhood/:neighborhoodId', listWorksByNeighborhood)
router.get(
  '/admin',
  authenticate,
  requireStaff,
  listAdminWorks,
)
router.get(
  '/admin/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  getAdminWorkById,
)
router.post(
  '/',
  authenticate,
  requireStaff,
  [body('title').trim().notEmpty().isLength({ max: 220 }), validate],
  postWork,
)
router.put(
  '/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  putWork,
)
router.post(
  '/:id/progress',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  postWorkProgress,
)
router.delete(
  '/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  deleteWork,
)
router.get('/:slug', [param('slug').trim().notEmpty().isLength({ max: 240 }), validate], getPublicWorkBySlug)

export default router
