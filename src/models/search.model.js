import { pool } from '../config/db.js'

const FIVE_DAYS_SEC = 5 * 24 * 60 * 60

/**
 * @param {string} raw — texto ya normalizado (sin caracteres especiales de LIKE)
 */
export async function searchPublicDatabase(raw) {
  const like = `%${raw}%`
  const lim = 8

  const [newsRows] = await pool.query(
    `SELECT n.id, n.slug, n.title, n.summary AS snippet, n.published_at
     FROM news n
     WHERE n.published_at <= NOW()
       AND COALESCE(n.status, 'published') IN ('published', 'scheduled')
       AND (n.title LIKE ? OR n.summary LIKE ?)
     ORDER BY n.published_at DESC
     LIMIT ?`,
    [like, like, lim],
  )

  const [eventRows] = await pool.query(
    `SELECT e.id, e.slug, e.title, e.summary AS snippet, e.place, e.event_date
     FROM events e
     WHERE e.is_active = 1
       AND (
         e.event_date >= NOW()
         OR TIMESTAMPDIFF(SECOND, e.event_date, NOW()) < ?
       )
       AND (e.title LIKE ? OR e.summary LIKE ? OR e.place LIKE ?)
     ORDER BY e.event_date ASC
     LIMIT ?`,
    [FIVE_DAYS_SEC, like, like, like, lim],
  )

  const [areaRows] = await pool.query(
    `SELECT a.slug, a.title, a.description AS snippet
     FROM areas a
     WHERE a.is_active = 1
       AND (a.title LIKE ? OR a.description LIKE ?)
     ORDER BY a.sort_order ASC, a.title ASC
     LIMIT ?`,
    [like, like, lim],
  )

  const [profileRows] = await pool.query(
    `SELECT a.slug, a.title, ap.hero_tag, ap.mission
     FROM area_profiles ap
     INNER JOIN areas a ON a.slug = ap.slug AND a.is_active = 1
     WHERE ap.hero_tag LIKE ? OR ap.mission LIKE ?
     ORDER BY a.sort_order ASC, a.title ASC
     LIMIT ?`,
    [like, like, lim],
  )

  const [areaServiceRows] = await pool.query(
    `SELECT a.slug, a.title, ap.services_json
     FROM area_profiles ap
     INNER JOIN areas a ON a.slug = ap.slug AND a.is_active = 1
     ORDER BY a.sort_order ASC, a.title ASC
     LIMIT ?`,
    [80],
  )

  const [tourismRows] = await pool.query(
    `SELECT t.slug, t.name, t.short_description AS snippet
     FROM tourism_places t
     WHERE t.is_active = 1
       AND (t.name LIKE ? OR t.short_description LIKE ? OR t.full_description LIKE ?)
     ORDER BY t.sort_order ASC, t.name ASC
     LIMIT ?`,
    [like, like, like, lim],
  )

  let gastronomyRows = []
  try {
    const [rows] = await pool.query(
      'SELECT venues_json FROM gastronomic_catalog_content WHERE id = 1 LIMIT 1',
    )
    gastronomyRows = rows
  } catch {
    gastronomyRows = []
  }

  let lodgingRows = []
  try {
    const [rows] = await pool.query(
      'SELECT venues_json FROM lodging_catalog_content WHERE id = 1 LIMIT 1',
    )
    lodgingRows = rows
  } catch {
    lodgingRows = []
  }

  let municipalServiceRows = []
  try {
    const [rows] = await pool.query(
      `SELECT id, slug, title, category, summary
       FROM municipal_services
       WHERE is_active = 1
         AND (title LIKE ? OR summary LIKE ? OR category LIKE ? OR description LIKE ?)
       ORDER BY sort_order ASC, title ASC
       LIMIT ?`,
      [like, like, like, like, lim],
    )
    municipalServiceRows = rows
  } catch {
    municipalServiceRows = []
  }

  let placeRows = []
  try {
    const [rows] = await pool.query(
      `SELECT slug, name, address, category_slug
       FROM map_places
       WHERE is_visible = 1
         AND (name LIKE ? OR address LIKE ? OR description LIKE ?)
       ORDER BY sort_order ASC
       LIMIT ?`,
      [like, like, like, lim],
    )
    placeRows = rows
  } catch {
    placeRows = []
  }

  let workRows = []
  try {
    const [rows] = await pool.query(
      `SELECT id, title, slug, status, location_label, description
       FROM public_works
       WHERE is_visible = 1
         AND (title LIKE ? OR description LIKE ? OR location_label LIKE ?)
       ORDER BY updated_at DESC
       LIMIT ?`,
      [like, like, like, lim],
    )
    workRows = rows
  } catch {
    workRows = []
  }

  return {
    newsRows,
    eventRows,
    areaRows,
    profileRows,
    areaServiceRows,
    tourismRows,
    gastronomyRows,
    lodgingRows,
    municipalServiceRows,
    workRows,
    placeRows,
  }
}
