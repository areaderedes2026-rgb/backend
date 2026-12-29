import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createTourismPlace,
  editTourismPlace,
  getTourismPlacePublicBySlug,
  getTourismPlacesAdmin,
  getTourismPlacesPublic,
  orderTourismPlaces,
  removeTourismPlace,
  showTourismPlace,
} from '../services/tourismPlace.service.js'

export const listTourismPlaces = asyncHandler(async (_req, res) => {
  res.json({ ok: true, places: await getTourismPlacesPublic() })
})

export const getTourismPlace = asyncHandler(async (req, res) => {
  res.json({ ok: true, place: await getTourismPlacePublicBySlug(req.params.slug) })
})

export const listTourismPlacesAdminCtrl = asyncHandler(async (_req, res) => {
  res.json({ ok: true, places: await getTourismPlacesAdmin() })
})

export const postTourismPlace = asyncHandler(async (req, res) => {
  res.status(201).json({ ok: true, place: await createTourismPlace(req.body) })
})

export const putTourismPlace = asyncHandler(async (req, res) => {
  res.json({ ok: true, place: await editTourismPlace(req.params.id, req.body) })
})

export const putTourismPlaceVisible = asyncHandler(async (req, res) => {
  res.json({ ok: true, place: await showTourismPlace(req.params.id, req.body?.isActive) })
})

export const putTourismPlacesOrder = asyncHandler(async (req, res) => {
  res.json({ ok: true, places: await orderTourismPlaces(req.body?.ids) })
})

export const deleteTourismPlace = asyncHandler(async (req, res) => {
  await removeTourismPlace(req.params.id)
  res.json({ ok: true })
})
