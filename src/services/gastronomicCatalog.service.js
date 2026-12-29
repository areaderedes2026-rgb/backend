import { getGastronomicCatalogContentRow } from '../models/gastronomicCatalog.model.js'
import { listVenues } from './venues.service.js'

export async function getGastronomicCatalogContent() {
  const [content, { items }] = await Promise.all([getGastronomicCatalogContentRow(), listVenues('gastronomia')])
  return content && { ...content, venues: items }
}
