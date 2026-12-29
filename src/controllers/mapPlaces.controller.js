import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createCategory,
  createPlace,
  getAdminMapPlaces,
  getPublicMap,
  getPublicPlace,
  removeCategory,
  removePlace,
  saveCategory,
  setPlaceVisible,
  sortCategories,
  updatePlace,
} from '../services/mapPlaces.service.js'

export const getMapPublic = asyncHandler(async (_req, res) => {
  res.json({ ok: true, ...(await getPublicMap()) })
})

export const getMapPlace = asyncHandler(async (req, res) => {
  res.json({ ok: true, item: await getPublicPlace(req.params.slug) })
})

export const getMapAdmin = asyncHandler(async (_req, res) => {
  res.json({ ok: true, ...(await getAdminMapPlaces()) })
})

export const postMapPlace = asyncHandler(async (req, res) => {
  res.status(201).json({ ok: true, item: await createPlace(req.body) })
})

export const putMapPlace = asyncHandler(async (req, res) => {
  res.json({ ok: true, item: await updatePlace(req.params.id, req.body) })
})

export const putMapPlaceVisible = asyncHandler(async (req, res) => {
  res.json({ ok: true, item: await setPlaceVisible(req.params.id, req.body?.isVisible) })
})

export const deleteMapPlaceCtl = asyncHandler(async (req, res) => {
  await removePlace(req.params.id)
  res.json({ ok: true })
})

export const postMapCategory = asyncHandler(async (req, res) => {
  res.status(201).json({ ok: true, categories: await createCategory(req.body) })
})

export const putMapCategory = asyncHandler(async (req, res) => {
  res.json({ ok: true, categories: await saveCategory(req.params.id, req.body) })
})

export const putMapCategoryOrder = asyncHandler(async (req, res) => {
  res.json({ ok: true, categories: await sortCategories(req.body?.ids) })
})

export const deleteMapCategoryCtl = asyncHandler(async (req, res) => {
  res.json({ ok: true, categories: await removeCategory(req.params.id) })
})
