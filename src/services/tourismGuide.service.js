import { getTourismGuideRow, upsertTourismGuideRow } from '../models/tourismGuide.model.js'

export async function getTourismGuidePublic() {
  return (await getTourismGuideRow()) || {}
}

export async function saveTourismGuide(body) {
  return upsertTourismGuideRow(body || {})
}
