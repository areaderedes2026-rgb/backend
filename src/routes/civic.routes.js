import { Router } from 'express'
import { body, param } from 'express-validator'
import multer from 'multer'
import {
  adminCategoriesCtrl,
  adminNewCountCtrl,
  adminPollsCtrl,
  adminReportCtrl,
  adminReportsCtrl,
  getCivicHomeCtrl,
  getCivicPollsCtrl,
  getCivicReportCtrl,
  patchAdminReportCtrl,
  postAdminPollCtrl,
  postCivicPhotoCtrl,
  postCivicReportCtrl,
  postCivicVoteCtrl,
  putAdminCategoryCtrl,
  putAdminPollCtrl,
} from '../controllers/civic.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { createRateLimiter } from '../middlewares/rateLimit.middleware.js'
import { ALLOWED_IMAGE_MIME } from '../middlewares/upload.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()
const reportLimit = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 8,
  message: 'Recibimos muchos reportes desde este origen. Esperá unos minutos.',
})
const voteLimit = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 12,
  message: 'Demasiados votos desde este origen. Intentá más tarde.',
})
const photoLimit = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 20,
  message: 'Demasiadas fotos. Intentá de nuevo en unos minutos.',
})

const uploadCivicPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3.5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype) && file.mimetype !== 'image/gif') {
      cb(null, true)
      return
    }
    cb(new Error('Solo se permiten fotos JPEG, PNG o WebP.'))
  },
})

router.get('/home', getCivicHomeCtrl)
router.get('/polls', getCivicPollsCtrl)
router.get(
  '/reports/:code',
  [param('code').trim().matches(/^R-\d{4}-\d{5}$/i), validate],
  getCivicReportCtrl,
)
router.post(
  '/reports',
  reportLimit,
  [
    body('categorySlug').trim().notEmpty().isLength({ max: 80 }),
    body('lat').isFloat({ min: -90, max: 90 }),
    body('lng').isFloat({ min: -180, max: 180 }),
    body('address').optional({ checkFalsy: true }).isString().isLength({ max: 220 }),
    body('description').optional({ checkFalsy: true }).isString().isLength({ max: 800 }),
    body('consent')
      .custom((v) => v === true || v === 'true')
      .withMessage('Necesitamos tu consentimiento para usar los datos.'),
    validate,
  ],
  postCivicReportCtrl,
)
router.post(
  '/photos',
  photoLimit,
  (req, res, next) => {
    uploadCivicPhoto.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ ok: false, error: err.message || 'Error al subir la foto.' })
        return
      }
      next()
    })
  },
  postCivicPhotoCtrl,
)
router.post(
  '/polls/:id/vote',
  voteLimit,
  [param('id').isInt({ min: 1 }), body('optionId').trim().notEmpty(), validate],
  postCivicVoteCtrl,
)

router.get('/admin/reports', authenticate, requireStaff, adminReportsCtrl)
router.get(
  '/admin/reports/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  adminReportCtrl,
)
router.patch(
  '/admin/reports/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  patchAdminReportCtrl,
)
router.get('/admin/categories', authenticate, requireStaff, adminCategoriesCtrl)
router.put(
  '/admin/categories',
  authenticate,
  requireStaff,
  [body('name').trim().notEmpty().isLength({ max: 80 }), validate],
  putAdminCategoryCtrl,
)
router.get('/admin/polls', authenticate, requireStaff, adminPollsCtrl)
router.post(
  '/admin/polls',
  authenticate,
  requireStaff,
  [body('question').trim().isLength({ min: 8, max: 280 }), validate],
  postAdminPollCtrl,
)
router.put(
  '/admin/polls/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  putAdminPollCtrl,
)
router.get('/admin/new-count', authenticate, requireStaff, adminNewCountCtrl)

export default router
