import { Router } from 'express'
import { body, param } from 'express-validator'
import {
  listAreas,
  getArea,
  listAreasAdmin,
  postArea,
  putArea,
  deleteArea,
  listAreaTopics,
  putAreaOrder,
} from '../controllers/area.controller.js'
import {
  getAreaProfileBySlug,
  getAreaProfileServiceById,
  getMyAreaProfileServices,
  putAreaProfileBySlug,
  putAreaProfileServiceById,
} from '../controllers/areaProfile.controller.js'
import {
  getAreasPageContentCtrl,
  putAreasPageContentCtrl,
} from '../controllers/areasPage.controller.js'
import {
  deleteAdminAreaOffice,
  getPublicAreaOffice,
  listAdminAreaOffices,
  listPublicAreaOffices,
  postAdminAreaOffice,
  putAdminAreaOffice,
} from '../controllers/areaOffice.controller.js'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()

const slugValidator = [param('slug').trim().matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), validate]

const officeSlugValidator = [
  param('officeSlug').trim().matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  validate,
]

router.get('/', listAreas)
router.get('/topics', listAreaTopics)
router.put('/order', authenticate, requireStaff, putAreaOrder)
router.get('/profile-services/mine', authenticate, getMyAreaProfileServices)
router.get('/admin/list', authenticate, requireStaff, listAreasAdmin)
router.get('/page-content', getAreasPageContentCtrl)
router.put('/page-content', authenticate, requireStaff, putAreasPageContentCtrl)

router.get(
  '/:slug/offices/admin/list',
  authenticate,
  requireStaff,
  slugValidator,
  listAdminAreaOffices,
)
router.post(
  '/:slug/offices',
  authenticate,
  requireStaff,
  slugValidator,
  [
    body('name').trim().notEmpty().isLength({ max: 200 }),
    body('slug').optional({ checkFalsy: true }).trim().isLength({ max: 90 }),
    body('iconKey').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
    body('description').optional().isString().isLength({ max: 20000 }),
    body('activities').optional().isArray({ max: 80 }),
    body('sortOrder').optional().isInt({ min: 0 }),
    validate,
  ],
  postAdminAreaOffice,
)
router.put(
  '/:slug/offices/id/:id',
  authenticate,
  requireStaff,
  slugValidator,
  [
    param('id').isInt({ min: 1 }),
    body('name').optional().trim().notEmpty().isLength({ max: 200 }),
    body('slug').optional({ checkFalsy: true }).trim().isLength({ max: 90 }),
    body('iconKey').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
    body('description').optional().isString().isLength({ max: 20000 }),
    body('activities').optional().isArray({ max: 80 }),
    body('sortOrder').optional().isInt({ min: 0 }),
    validate,
  ],
  putAdminAreaOffice,
)
router.delete(
  '/:slug/offices/id/:id',
  authenticate,
  requireStaff,
  slugValidator,
  [param('id').isInt({ min: 1 }), validate],
  deleteAdminAreaOffice,
)

router.get('/:slug/offices', slugValidator, listPublicAreaOffices)
router.get('/:slug/offices/:officeSlug', slugValidator, officeSlugValidator, getPublicAreaOffice)

router.get('/:slug/profile', slugValidator, getAreaProfileBySlug)
router.get(
  '/:slug/profile/services/:serviceId',
  authenticate,
  slugValidator,
  [param('serviceId').trim().isLength({ min: 1, max: 120 }), validate],
  getAreaProfileServiceById,
)
router.put(
  '/:slug/profile/services/:serviceId',
  authenticate,
  slugValidator,
  [
    param('serviceId').trim().isLength({ min: 1, max: 120 }),
    body('expectedUpdatedAt').optional({ nullable: true }).isISO8601(),
    body('service').optional().isObject(),
    body('service.title').optional().isString().isLength({ max: 180 }),
    body('service.description').optional().isString().isLength({ max: 2200 }),
    body('service.mode').optional().isString().isLength({ max: 140 }),
    body('service.imageUrl').optional().isString().isLength({ max: 2048 }),
    body('service.personInCharge').optional().isString().isLength({ max: 200 }),
    body('service.generalObjective').optional().isString().isLength({ max: 3000 }),
    body('service.sortOrder').optional().isInt({ min: 0 }),
    body('service.projects').optional().isArray({ max: 40 }),
    body('service.projects.*.id').optional().isString().isLength({ max: 120 }),
    body('service.projects.*.title').optional().isString().isLength({ max: 180 }),
    body('service.projects.*.description').optional().isString().isLength({ max: 2200 }),
    body('service.projects.*.status').optional().isString().isLength({ max: 120 }),
    body('service.projects.*.imageUrl').optional().isString().isLength({ max: 2048 }),
    body('service.projects.*.linkUrl').optional().isString().isLength({ max: 2048 }),
    body('service.projects.*.linkLabel').optional().isString().isLength({ max: 80 }),
    body('service.contactSection').optional().isObject(),
    body('service.contactSection.enabled').optional().isBoolean(),
    body('service.contactSection.title').optional().isString().isLength({ max: 80 }),
    body('service.contactSection.items').optional().isArray({ max: 12 }),
    body('service.contactSection.items.*.id').optional().isString().isLength({ max: 120 }),
    body('service.contactSection.items.*.type').optional().isString().isLength({ max: 20 }),
    body('service.contactSection.items.*.label').optional().isString().isLength({ max: 80 }),
    body('service.contactSection.items.*.value').optional().isString().isLength({ max: 200 }),
    body('service.contactSection.items.*.note').optional().isString().isLength({ max: 160 }),
    body('service.contactSection.items.*.url').optional().isString().isLength({ max: 2048 }),
    body('service.gallerySection').optional().isObject(),
    body('service.gallerySection.enabled').optional().isBoolean(),
    body('service.gallerySection.title').optional().isString().isLength({ max: 80 }),
    body('service.gallerySection.images').optional().isArray({ max: 24 }),
    body('service.gallerySection.images.*.id').optional().isString().isLength({ max: 120 }),
    body('service.gallerySection.images.*.imageUrl').optional().isString().isLength({ max: 2048 }),
    body('service.gallerySection.images.*.caption').optional().isString().isLength({ max: 160 }),
    body('service.authoritySection').optional().isObject(),
    body('service.authoritySection.enabled').optional().isBoolean(),
    body('service.authoritySection.title').optional().isString().isLength({ max: 80 }),
    body('service.authoritySection.intro').optional().isString().isLength({ max: 600 }),
    body('service.authoritySection.people').optional().isArray({ max: 12 }),
    body('service.authoritySection.people.*.id').optional().isString().isLength({ max: 120 }),
    body('service.authoritySection.people.*.name').optional().isString().isLength({ max: 160 }),
    body('service.authoritySection.people.*.role').optional().isString().isLength({ max: 180 }),
    body('service.authoritySection.people.*.bio').optional().isString().isLength({ max: 1200 }),
    body('service.authoritySection.people.*.photoUrl').optional().isString().isLength({ max: 2048 }),
    validate,
  ],
  putAreaProfileServiceById,
)
router.put(
  '/:slug/profile',
  authenticate,
  requireStaff,
  slugValidator,
  putAreaProfileBySlug,
)

router.get('/:slug', slugValidator, getArea)

router.post(
  '/',
  authenticate,
  requireStaff,
  [
    body('title').trim().notEmpty().isLength({ max: 160 }),
    body('description').trim().notEmpty(),
    body('slug').optional({ checkFalsy: true }).trim().isLength({ max: 90 }),
    body('coverImage').optional({ checkFalsy: true }).trim().isLength({ max: 2048 }),
    body('iconKey').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
    body('sortOrder').optional().isInt({ min: 0 }),
    validate,
  ],
  postArea,
)

router.put(
  '/id/:id',
  authenticate,
  requireStaff,
  [
    param('id').isInt({ min: 1 }),
    body('title').optional().trim().notEmpty().isLength({ max: 160 }),
    body('description').optional().trim().notEmpty(),
    body('slug').optional({ checkFalsy: true }).trim().isLength({ max: 90 }),
    body('coverImage').optional({ checkFalsy: true }).trim().isLength({ max: 2048 }),
    body('iconKey').optional({ checkFalsy: true }).trim().isLength({ max: 40 }),
    body('sortOrder').optional().isInt({ min: 0 }),
    body('isActive').optional().isBoolean(),
    validate,
  ],
  putArea,
)

router.delete(
  '/id/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  deleteArea,
)

export default router
