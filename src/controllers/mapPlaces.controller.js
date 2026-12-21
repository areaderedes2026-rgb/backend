import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createPlace,
  getAdminMapPlaces,
  getPublicMap,
  getPublicPlace,
  removePlace,
  saveCategory,
  updatePlace,
} from '../services/mapPlaces.service.js'

export const getMapPublic = asyncHandler(async (_req, res) => {
  const content = await getPublicMap()
  res.status(200).json({ ok: true, ...content })
})

export const getMapPlace = asyncHandler(async (req, res) => {
  const item = await getPublicPlace(req.params.slug)
  res.status(200).json({ ok: true, item })
})

export const getMapAdmin = asyncHandler(async (_req, res) => {
  const data = await getAdminMapPlaces()
  res.status(200).json({ ok: true, ...data })
})

export const postMapPlace = asyncHandler(async (req, res) => {
  const item = await createPlace(req.body)
  res.status(201).json({ ok: true, item })
})

export const putMapPlace = asyncHandler(async (req, res) => {
  const item = await updatePlace(req.params.id, req.body)
  res.status(200).json({ ok: true, item })
})

export const deleteMapPlaceCtl = asyncHandler(async (req, res) => {
  await removePlace(req.params.id)
  res.status(200).json({ ok: true })
})

export const putMapCategory = asyncHandler(async (req, res) => {
  const item = await saveCategory(req.params.id, req.body)
  res.status(200).json({ ok: true, item })
})
