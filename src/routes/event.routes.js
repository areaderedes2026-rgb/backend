import { Router } from 'express'
import { body, param } from 'express-validator'
import {
  calendarIcsCtrl,
  deleteEventCtrl,
  getEventBySlugCtrl,
  listEventCategoriesCtrl,
  listEventDaysCtrl,
  listEventsAdminCtrl,
  listEventsCtrl,
  listPastEventsCtrl,
  postEventCtrl,
  putEventCategoryCtrl,
  putEventCtrl,
} from '../controllers/event.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()

router.get('/', listEventsCtrl)
router.get('/calendar.ics', calendarIcsCtrl)
router.get('/categories', listEventCategoriesCtrl)
router.get('/past', listPastEventsCtrl)
router.get('/days', listEventDaysCtrl)
router.get('/slug/:slug', getEventBySlugCtrl)
router.get('/admin', authenticate, requireStaff, listEventsAdminCtrl)

router.put(
  '/categories/:slug',
  authenticate,
  requireStaff,
  [param('slug').trim().notEmpty(), body('name').trim().notEmpty(), validate],
  putEventCategoryCtrl,
)

router.post(
  '/',
  authenticate,
  requireStaff,
  [
    body('title').trim().notEmpty().isLength({ max: 180 }),
    body('place').trim().notEmpty().isLength({ max: 180 }),
    body('flyerUrl').trim().notEmpty().isLength({ max: 2048 }),
    body('summary').optional().trim().isLength({ max: 4000 }),
    body('slug').optional().trim().isLength({ max: 220 }),
    body('eventDate').notEmpty().isISO8601(),
    body('endsAt').optional({ nullable: true, checkFalsy: true }).isISO8601(),
    body('hasTime').optional().isBoolean(),
    body('categorySlug').optional().trim().isLength({ max: 80 }),
    body('mapPlaceSlug').optional().trim().isLength({ max: 160 }),
    body('isFeatured').optional().isBoolean(),
    body('ticketType').optional().isIn(['free', 'paid']),
    body('ticketUrl').optional().trim().isLength({ max: 2048 }),
    body('externalUrl').optional().trim().isLength({ max: 2048 }),
    body('sortOrder').optional().isInt({ min: 0 }),
    body('isActive').optional().isBoolean(),
    validate,
  ],
  postEventCtrl,
)

router.put(
  '/:id',
  authenticate,
  requireStaff,
  [
    param('id').isInt({ min: 1 }),
    body('title').trim().notEmpty().isLength({ max: 180 }),
    body('place').trim().notEmpty().isLength({ max: 180 }),
    body('flyerUrl').trim().notEmpty().isLength({ max: 2048 }),
    body('summary').optional().trim().isLength({ max: 4000 }),
    body('slug').optional().trim().isLength({ max: 220 }),
    body('eventDate').notEmpty().isISO8601(),
    body('endsAt').optional({ nullable: true, checkFalsy: true }).isISO8601(),
    body('hasTime').optional().isBoolean(),
    body('categorySlug').optional().trim().isLength({ max: 80 }),
    body('mapPlaceSlug').optional().trim().isLength({ max: 160 }),
    body('isFeatured').optional().isBoolean(),
    body('ticketType').optional().isIn(['free', 'paid']),
    body('ticketUrl').optional().trim().isLength({ max: 2048 }),
    body('externalUrl').optional().trim().isLength({ max: 2048 }),
    body('sortOrder').optional().isInt({ min: 0 }),
    body('isActive').optional().isBoolean(),
    validate,
  ],
  putEventCtrl,
)

router.delete(
  '/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  deleteEventCtrl,
)

export default router
