import { Router } from 'express'
import { body, param, query } from 'express-validator'
import {
  listNews,
  listNewsFeed,
  listNewsOverview,
  getNewsDetailContext,
  getNews,
  postNews,
  putNews,
  deleteNews,
  postNewsInteraction,
  getNewsStats,
  getNewsSettings,
  listAdminNews,
  putNewsSettings,
  getNewsSitemap,
} from '../controllers/news.controller.js'
import {
  deleteStoryGroup,
  listAdminStories,
  listPublicStories,
  postStoryGroup,
  putStoryGroup,
  putStoryOrder,
} from '../controllers/newsStory.controller.js'
import { authenticate, optionalAuthenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { validate } from '../middlewares/validate.middleware.js'

const router = Router()

router.get('/', optionalAuthenticate, listNews)
router.get('/sitemap.xml', getNewsSitemap)

/** Listado público: tarjetas livianas (sin cuerpo), filtradas y paginadas en el servidor. */
router.get(
  '/feed',
  [
    query('q').optional().isString().isLength({ max: 120 }),
    query('cat').optional().isString().isLength({ max: 130 }),
    query('mes').optional().matches(/^\d{4}(-(0[1-9]|1[0-2]))?$/),
    query('orden').optional().isIn(['recientes', 'antiguas']),
    query('offset').optional().isInt({ min: 0, max: 100000 }),
    query('limit').optional().isInt({ min: 1, max: 600 }),
    query('sinDestacadas').optional().isIn(['0', '1']),
    validate,
  ],
  listNewsFeed,
)
router.get('/overview', listNewsOverview)

router.get('/stories', listPublicStories)
router.get('/story-groups', authenticate, requireStaff, listAdminStories)
router.post('/story-groups', authenticate, requireStaff, postStoryGroup)
router.put('/story-groups/reorder', authenticate, requireStaff, putStoryOrder)
router.put(
  '/story-groups/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  putStoryGroup,
)
router.delete(
  '/story-groups/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  deleteStoryGroup,
)

router.get('/stats/overview', authenticate, requireStaff, getNewsStats)

router.get('/admin-list', authenticate, requireStaff, listAdminNews)
router.get('/settings', authenticate, requireStaff, getNewsSettings)
router.put(
  '/settings',
  authenticate,
  requireStaff,
  [
    body('whatsappChannelUrl').optional().isString().isLength({ max: 500 }),
    body('topicIds').optional().isArray({ max: 4 }),
    body('topicIds.*').optional().isInt({ min: 1 }),
    validate,
  ],
  putNewsSettings,
)

router.get(
  '/:idOrSlug',
  optionalAuthenticate,
  [param('idOrSlug').trim().notEmpty().isLength({ max: 300 }), validate],
  getNews,
)

router.get(
  '/:idOrSlug/context',
  optionalAuthenticate,
  [param('idOrSlug').trim().notEmpty().isLength({ max: 300 }), validate],
  getNewsDetailContext,
)

router.post(
  '/',
  authenticate,
  requireStaff,
  [
    body('title').trim().notEmpty().isLength({ max: 500 }),
    body('summary').optional({ nullable: true }).trim(),
    body('body').optional({ nullable: true }).trim(),
    body('slug').optional().trim().isLength({ max: 220 }),
    body('categoryId').optional().isInt({ min: 1 }),
    body('imageUrl').optional({ nullable: true }),
    body('galleryUrls').optional().isArray({ max: 20 }),
    body('galleryUrls.*').optional().isString().isLength({ max: 2048 }),
    body('attachments').optional().isArray({ max: 3 }),
    body('attachments.*.label').optional().isString().isLength({ max: 180 }),
    body('attachments.*.url').optional().isString().isLength({ max: 2048 }),
    body('publishedAt').optional().isISO8601(),
    body('scheduledAt').optional({ nullable: true }).isISO8601(),
    body('status').optional().isIn(['draft', 'scheduled', 'published']),
    body('byline').optional({ nullable: true }).isString().isLength({ max: 180 }),
    body('coverCaption').optional({ nullable: true }).isString().isLength({ max: 300 }),
    body('coverCredit').optional({ nullable: true }).isString().isLength({ max: 180 }),
    body('coverFocal').optional({ nullable: true }).isString().isLength({ max: 40 }),
    body('highlightText').optional({ nullable: true }).isString().isLength({ max: 4000 }),
    body('seoTitle').optional({ nullable: true }).isString().isLength({ max: 180 }),
    body('seoDescription').optional({ nullable: true }).isString().isLength({ max: 320 }),
    body('relatedIds').optional().isArray({ max: 8 }),
    body('tagIds').optional().isArray({ max: 12 }),
    body('tagIds.*').optional().isInt({ min: 1 }),
    body('galleryItems').optional().isArray({ max: 20 }),
    body('featured').optional().isBoolean({ loose: true }),
    body('isFeatured').optional().isBoolean({ loose: true }),
    validate,
  ],
  postNews,
)

router.post(
  '/:idOrSlug/interactions',
  [
    param('idOrSlug').trim().notEmpty().isLength({ max: 300 }),
    body('type').isIn(['view', 'share', 'useful', 'not_useful']),
    body('channel')
      .optional({ nullable: true })
      .isIn(['facebook', 'whatsapp', 'instagram', 'twitter', 'native', 'copy_link']),
    validate,
  ],
  postNewsInteraction,
)

router.put(
  '/:id',
  authenticate,
  requireStaff,
  [
    param('id').isInt({ min: 1 }),
    body('title').optional().trim().notEmpty().isLength({ max: 500 }),
    body('summary').optional().trim(),
    body('body').optional().trim(),
    body('slug').optional().trim().isLength({ max: 220 }),
    body('categoryId').optional().isInt({ min: 1 }),
    body('imageUrl').optional({ nullable: true }),
    body('galleryUrls').optional().isArray({ max: 20 }),
    body('galleryUrls.*').optional().isString().isLength({ max: 2048 }),
    body('attachments').optional().isArray({ max: 3 }),
    body('attachments.*.label').optional().isString().isLength({ max: 180 }),
    body('attachments.*.url').optional().isString().isLength({ max: 2048 }),
    body('publishedAt').optional().isISO8601(),
    body('scheduledAt').optional({ nullable: true }).isISO8601(),
    body('status').optional().isIn(['draft', 'scheduled', 'published']),
    body('byline').optional({ nullable: true }).isString().isLength({ max: 180 }),
    body('coverCaption').optional({ nullable: true }).isString().isLength({ max: 300 }),
    body('coverCredit').optional({ nullable: true }).isString().isLength({ max: 180 }),
    body('coverFocal').optional({ nullable: true }).isString().isLength({ max: 40 }),
    body('highlightText').optional({ nullable: true }).isString().isLength({ max: 4000 }),
    body('seoTitle').optional({ nullable: true }).isString().isLength({ max: 180 }),
    body('seoDescription').optional({ nullable: true }).isString().isLength({ max: 320 }),
    body('relatedIds').optional().isArray({ max: 8 }),
    body('tagIds').optional().isArray({ max: 12 }),
    body('tagIds.*').optional().isInt({ min: 1 }),
    body('galleryItems').optional().isArray({ max: 20 }),
    body('featured').optional().isBoolean({ loose: true }),
    body('isFeatured').optional().isBoolean({ loose: true }),
    validate,
  ],
  putNews,
)

router.delete(
  '/:id',
  authenticate,
  requireStaff,
  [param('id').isInt({ min: 1 }), validate],
  deleteNews,
)

export default router
