import { getLodgingCatalogContentRow } from '../models/lodgingCatalog.model.js'
import { listVenues } from './venues.service.js'

export async function getLodgingCatalogContent() {
  const [content, { items }] = await Promise.all([getLodgingCatalogContentRow(), listVenues('hospedajes')])
  return content && { ...content, venues: items }
}
