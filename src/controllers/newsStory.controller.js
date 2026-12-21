import { asyncHandler } from '../utils/asyncHandler.js'
import {
  createStoryGroup,
  getPublicStoryGroups,
  getStoryGroupsAdmin,
  removeStoryGroup,
  reorderStoryGroupList,
  updateStoryGroup,
} from '../services/newsStory.service.js'

export const listPublicStories = asyncHandler(async (_req, res) => {
  const items = await getPublicStoryGroups()
  res.status(200).json({ ok: true, items })
})

export const listAdminStories = asyncHandler(async (_req, res) => {
  const items = await getStoryGroupsAdmin()
  res.status(200).json({ ok: true, items })
})

export const postStoryGroup = asyncHandler(async (req, res) => {
  const item = await createStoryGroup(req.body)
  res.status(201).json({ ok: true, item })
})

export const putStoryGroup = asyncHandler(async (req, res) => {
  const item = await updateStoryGroup(req.params.id, req.body)
  res.status(200).json({ ok: true, item })
})

export const deleteStoryGroup = asyncHandler(async (req, res) => {
  await removeStoryGroup(req.params.id)
  res.status(200).json({ ok: true })
})

export const putStoryOrder = asyncHandler(async (req, res) => {
  const items = await reorderStoryGroupList(req.body.ids)
  res.status(200).json({ ok: true, items })
})
