import { Router } from 'express'
import { authenticate, requireStaff } from '../middlewares/auth.middleware.js'
import { createVenue, listVenues, orderVenues, removeVenue, showVenue, updateVenue } from '../services/venues.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'

/** Locales de un catálogo. `kind`: `gastronomia` u `hospedajes`. */
export function venuesRouter(kind) {
  const router = Router()
  const staff = [authenticate, requireStaff]
  const answer = (task, status = 200) => asyncHandler(async (req, res) => res.status(status).json({ ok: true, ...(await task(req)) }))

  router.get('/', answer(() => listVenues(kind)))
  router.get('/admin', staff, answer(() => listVenues(kind, { onlyActive: false })))
  router.post('/', staff, answer(async (req) => ({ item: await createVenue(kind, req.body) }), 201))
  router.put('/order', staff, answer((req) => orderVenues(kind, req.body?.ids)))
  router.put('/:id', staff, answer(async (req) => ({ item: await updateVenue(kind, req.params.id, req.body) })))
  router.put('/:id/visible', staff, answer(async (req) => ({ item: await showVenue(kind, req.params.id, req.body?.isActive) })))
  router.delete('/:id', staff, answer(async (req) => {
    await removeVenue(kind, req.params.id)
    return {}
  }))
  return router
}
