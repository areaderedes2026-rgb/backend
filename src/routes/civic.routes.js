import { Router } from 'express'
import { param } from 'express-validator'
import multer from 'multer'
import * as ctrl from '../controllers/civic.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { createRateLimiter } from '../middlewares/rateLimit.middleware.js'
import { ALLOWED_IMAGE_MIME } from '../middlewares/upload.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'
import { clientIp } from '../utils/clientIp.js'

const router = Router()
const TEN_MINUTES = 10 * 60_000
const limit = (name, max, message) => createRateLimiter({ windowMs: TEN_MINUTES, max, message, keyOf: (req) => `civic:${name}:${clientIp(req)}` })
const PHOTO_MB = 6

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_MB * 1024 * 1024 },
  fileFilter: (_req, file, done) =>
    ALLOWED_IMAGE_MIME.has(file.mimetype) && file.mimetype !== 'image/gif' ? done(null, true) : done(new Error('Tiene que ser una foto JPG, PNG o WEBP.')),
}).single('file')

function receivePhoto(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next()
    return res.status(400).json({ ok: false, error: error.code === 'LIMIT_FILE_SIZE' ? `La foto pesa más de ${PHOTO_MB} MB.` : error.message })
  })
}

const numericId = [param('id').isInt({ min: 1 }).withMessage('Ese registro no existe.'), validate]

router.get('/home', ctrl.getHome)
router.get('/polls', ctrl.getPolls)
router.get(
  '/reports/:code',
  limit('seguimiento', 80, 'Hiciste muchas búsquedas seguidas. Esperá unos minutos.'),
  [param('code').trim().matches(/^R-\d{4}-\d{5,}$/i).withMessage('El número tiene esta forma: R-2026-00012.'), validate],
  ctrl.getReport,
)
router.post('/reports', limit('reportes', 12, 'Recibimos muchos reportes seguidos desde esta conexión. Esperá unos minutos.'), ctrl.postReport)
router.post('/photos', limit('fotos', 40, 'Subiste muchas fotos seguidas. Esperá unos minutos.'), receivePhoto, ctrl.postPhoto)
router.post('/polls/:id/vote', limit('votos', 40, 'Recibimos muchos votos seguidos desde esta conexión. Esperá unos minutos.'), numericId, ctrl.postVote)

const admin = Router()
admin.use(authenticate, requireStaff)
admin.get('/new-count', ctrl.adminNewCount)
admin.get('/reports', ctrl.adminReports)
admin.route('/reports/:id').all(numericId).get(ctrl.adminReport).patch(ctrl.patchReport).delete(ctrl.removeReport)
admin.route('/categories').get(ctrl.adminCategories).post(ctrl.postCategory)
admin.put('/categories/order', ctrl.orderCategories)
admin.route('/categories/:slug').put(ctrl.putCategory).delete(ctrl.removeCategory)
admin.route('/polls').get(ctrl.adminPolls).post(ctrl.postPoll)
admin.route('/polls/:id').all(numericId).put(ctrl.putPoll).delete(ctrl.removePoll)
router.use('/admin', admin)

export default router
