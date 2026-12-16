import { pool } from '../config/db.js'

function parseJsonSafe(value, fallback) {
  if (value == null) return fallback
  if (typeof value === 'object') return value
  if (typeof value !== 'string') return fallback
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function unpackSlidesJson(value) {
  const parsed = parseJsonSafe(value, [])
  if (Array.isArray(parsed)) {
    return { slides: parsed, newsOverlay: null, highlights: null }
  }
  if (parsed && typeof parsed === 'object') {
    return {
      slides: Array.isArray(parsed.slides) ? parsed.slides : [],
      newsOverlay: parsed.newsOverlay && typeof parsed.newsOverlay === 'object' ? parsed.newsOverlay : null,
      highlights: parsed.highlights && typeof parsed.highlights === 'object' ? parsed.highlights : null,
    }
  }
  return { slides: [], newsOverlay: null, highlights: null }
}

function mapHomeHeroRow(row) {
  if (!row) return null
  const packed = unpackSlidesJson(row.slides_json)
  return {
    displayMode: row.display_mode === 'carousel' ? 'carousel' : 'single',
    activeSlideId: row.active_slide_id || '',
    autoplayEnabled: row.autoplay_enabled !== 0,
    autoplaySeconds: Number(row.autoplay_seconds) || 6,
    newsOverlay: packed.newsOverlay,
    highlights: packed.highlights,
    slides: packed.slides,
    updatedAt: row.updated_at,
  }
}

export async function getHomeHeroContentRow() {
  const [rows] = await pool.query('SELECT * FROM home_hero_content WHERE id = 1 LIMIT 1')
  return mapHomeHeroRow(rows[0] ?? null)
}

export async function upsertHomeHeroContentRow(payload) {
  await pool.query(
    `INSERT INTO home_hero_content (
      id,
      display_mode,
      active_slide_id,
      autoplay_enabled,
      autoplay_seconds,
      slides_json
    ) VALUES (1, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      display_mode = VALUES(display_mode),
      active_slide_id = VALUES(active_slide_id),
      autoplay_enabled = VALUES(autoplay_enabled),
      autoplay_seconds = VALUES(autoplay_seconds),
      slides_json = VALUES(slides_json),
      updated_at = CURRENT_TIMESTAMP(3)`,
    [
      payload.displayMode,
      payload.activeSlideId,
      payload.autoplayEnabled ? 1 : 0,
      payload.autoplaySeconds,
      JSON.stringify({
        version: 2,
        slides: payload.slides,
        newsOverlay: payload.newsOverlay || null,
        highlights: payload.highlights || null,
      }),
    ],
  )
  return getHomeHeroContentRow()
}
