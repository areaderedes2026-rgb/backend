import { pool } from '../config/db.js'
import { addDailyView } from './newsPublic.model.js'

const SELECT_JOIN = `n.id, n.slug, n.title, n.summary, n.body, n.published_at, n.category_id,
  n.image_url, n.is_featured, n.created_by, n.updated_by, n.created_at, n.updated_at,
  n.status, n.scheduled_at, n.byline, n.cover_caption, n.cover_credit, n.cover_focal,
  n.highlight_text, n.seo_title, n.seo_description, n.related_ids,
  c.name AS category_name, c.slug AS category_slug,
  creator.username AS creator_username, creator.full_name AS creator_full_name,
  editor.username AS editor_username, editor.full_name AS editor_full_name,
  COALESCE(ns.views_count, 0) AS views_count,
  COALESCE(ns.share_facebook_count, 0) AS share_facebook_count,
  COALESCE(ns.share_whatsapp_count, 0) AS share_whatsapp_count,
  COALESCE(ns.share_instagram_count, 0) AS share_instagram_count,
  COALESCE(ns.share_twitter_count, 0) AS share_twitter_count,
  COALESCE(ns.share_native_count, 0) AS share_native_count,
  COALESCE(ns.share_copy_link_count, 0) AS share_copy_link_count,
  COALESCE(ns.useful_yes_count, 0) AS useful_yes_count,
  COALESCE(ns.useful_no_count, 0) AS useful_no_count,
  ns.last_viewed_at, ns.last_shared_at`

export const PUBLIC_VISIBLE_SQL = `(
  COALESCE(n.status, 'published') = 'published'
  OR (
    COALESCE(n.status, 'published') = 'scheduled'
    AND n.published_at IS NOT NULL
    AND n.published_at <= CURRENT_TIMESTAMP(3)
  )
)`

export async function findAllNews({ includeUnpublished = false } = {}) {
  const where = includeUnpublished ? '' : `WHERE ${PUBLIC_VISIBLE_SQL}`
  const [rows] = await pool.query(
    `SELECT ${SELECT_JOIN}
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     LEFT JOIN users creator ON creator.id = n.created_by
     LEFT JOIN users editor ON editor.id = n.updated_by
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     ${where}
     ORDER BY n.published_at DESC, n.id DESC`,
  )
  return rows
}

export async function findNewsByIdOrSlug(idOrSlug) {
  const raw = String(idOrSlug).trim()
  if (/^\d+$/.test(raw)) {
    const [rows] = await pool.query(
      `SELECT ${SELECT_JOIN}
       FROM news n
       LEFT JOIN categories c ON c.id = n.category_id
       LEFT JOIN users creator ON creator.id = n.created_by
       LEFT JOIN users editor ON editor.id = n.updated_by
       LEFT JOIN news_stats ns ON ns.news_id = n.id
       WHERE n.id = ?
       LIMIT 1`,
      [Number(raw)],
    )
    return rows[0] ?? null
  }
  const [rows] = await pool.query(
    `SELECT ${SELECT_JOIN}
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     LEFT JOIN users creator ON creator.id = n.created_by
     LEFT JOIN users editor ON editor.id = n.updated_by
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     WHERE n.slug = ?
     LIMIT 1`,
    [raw],
  )
  return rows[0] ?? null
}

export async function findNewsById(id) {
  const [rows] = await pool.query(
    `SELECT ${SELECT_JOIN}
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     LEFT JOIN users creator ON creator.id = n.created_by
     LEFT JOIN users editor ON editor.id = n.updated_by
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     WHERE n.id = ?
     LIMIT 1`,
    [id],
  )
  return rows[0] ?? null
}

export async function findNewsBySlug(slug) {
  const [rows] = await pool.query(
    `SELECT ${SELECT_JOIN}
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     LEFT JOIN users creator ON creator.id = n.created_by
     LEFT JOIN users editor ON editor.id = n.updated_by
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     WHERE n.slug = ?
     LIMIT 1`,
    [slug],
  )
  return rows[0] ?? null
}

export async function createNews({
  slug,
  title,
  summary,
  body,
  publishedAt,
  categoryId,
  imageUrl,
  isFeatured = false,
  createdBy,
  status = 'published',
  scheduledAt = null,
  byline = null,
  coverCaption = null,
  coverCredit = null,
  coverFocal = null,
  highlightText = null,
  seoTitle = null,
  seoDescription = null,
  relatedIds = null,
}) {
  const featured = isFeatured ? 1 : 0
  const [result] = await pool.query(
    `INSERT INTO news (
      slug, title, summary, body, published_at, category_id, image_url, is_featured,
      created_by, updated_by, status, scheduled_at, byline, cover_caption, cover_credit,
      cover_focal, highlight_text, seo_title, seo_description, related_ids
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      slug,
      title,
      summary,
      body,
      publishedAt,
      categoryId ?? null,
      imageUrl ?? null,
      featured,
      createdBy ?? null,
      createdBy ?? null,
      status || 'published',
      scheduledAt,
      byline,
      coverCaption,
      coverCredit,
      coverFocal,
      highlightText,
      seoTitle,
      seoDescription,
      relatedIds,
    ],
  )
  if (featured) {
    await enforceFeaturedLimit(result.insertId)
  }
  return findNewsById(result.insertId)
}

export async function clearOtherFeatured(keepId) {
  await enforceFeaturedLimit(keepId)
}

const MAX_FEATURED = 3

export async function enforceFeaturedLimit(keepId) {
  const [rows] = await pool.query(
    `SELECT id FROM news
     WHERE is_featured = 1 AND id != ?
     ORDER BY published_at DESC, id DESC`,
    [keepId],
  )
  if (rows.length < MAX_FEATURED) return
  const extra = rows.slice(MAX_FEATURED - 1).map((r) => r.id)
  if (!extra.length) return
  await pool.query(
    `UPDATE news SET is_featured = 0 WHERE id IN (${extra.map(() => '?').join(',')})`,
    extra,
  )
}

async function columnExists(table, column) {
  const [cols] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  )
  return cols.length > 0
}

async function addColumnIfMissing(table, column, ddl) {
  if (await columnExists(table, column)) return
  await pool.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`)
}

export async function ensureNewsFeaturedColumn() {
  await addColumnIfMissing(
    'news',
    'is_featured',
    'is_featured TINYINT(1) NOT NULL DEFAULT 0 AFTER image_url',
  )
}

export async function ensureNewsPublicSchema() {
  await ensureNewsFeaturedColumn()
  await addColumnIfMissing(
    'news',
    'status',
    "status VARCHAR(20) NOT NULL DEFAULT 'published' AFTER is_featured",
  )
  await addColumnIfMissing(
    'news',
    'scheduled_at',
    'scheduled_at DATETIME(3) NULL AFTER status',
  )
  await addColumnIfMissing(
    'news',
    'byline',
    'byline VARCHAR(180) NULL AFTER scheduled_at',
  )
  await addColumnIfMissing(
    'news',
    'cover_caption',
    'cover_caption VARCHAR(300) NULL AFTER byline',
  )
  await addColumnIfMissing(
    'news',
    'cover_credit',
    'cover_credit VARCHAR(180) NULL AFTER cover_caption',
  )
  await addColumnIfMissing(
    'news',
    'cover_focal',
    'cover_focal VARCHAR(40) NULL AFTER cover_credit',
  )
  await addColumnIfMissing(
    'news',
    'highlight_text',
    'highlight_text TEXT NULL AFTER cover_focal',
  )
  await addColumnIfMissing(
    'news',
    'seo_title',
    'seo_title VARCHAR(180) NULL AFTER highlight_text',
  )
  await addColumnIfMissing(
    'news',
    'seo_description',
    'seo_description VARCHAR(320) NULL AFTER seo_title',
  )
  await addColumnIfMissing(
    'news',
    'related_ids',
    'related_ids JSON NULL AFTER seo_description',
  )
  await addColumnIfMissing(
    'news_stats',
    'share_twitter_count',
    'share_twitter_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER share_instagram_count',
  )
  await addColumnIfMissing(
    'news_stats',
    'useful_yes_count',
    'useful_yes_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER share_copy_link_count',
  )
  await addColumnIfMissing(
    'news_stats',
    'useful_no_count',
    'useful_no_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER useful_yes_count',
  )
  await addColumnIfMissing(
    'news_images',
    'caption',
    'caption VARCHAR(300) NULL AFTER image_url',
  )
  await addColumnIfMissing(
    'news_images',
    'credit',
    'credit VARCHAR(180) NULL AFTER caption',
  )
}

export async function ensureNewsStats(newsId) {
  await pool.query(
    `INSERT INTO news_stats (news_id)
     VALUES (?)
     ON DUPLICATE KEY UPDATE news_id = news_id`,
    [newsId],
  )
}

export async function recordNewsView(newsId) {
  await ensureNewsStats(newsId)
  await pool.query(
    `UPDATE news_stats
     SET views_count = views_count + 1,
         last_viewed_at = CURRENT_TIMESTAMP(3)
     WHERE news_id = ?`,
    [newsId],
  )
  await addDailyView(newsId)
}

export async function recordNewsUseful(newsId, useful) {
  await ensureNewsStats(newsId)
  const col = useful ? 'useful_yes_count' : 'useful_no_count'
  await pool.query(
    `UPDATE news_stats SET ${col} = ${col} + 1 WHERE news_id = ?`,
    [newsId],
  )
}

export async function recordNewsShare(newsId, channel) {
  const channelMap = {
    facebook: 'share_facebook_count',
    whatsapp: 'share_whatsapp_count',
    instagram: 'share_instagram_count',
    twitter: 'share_twitter_count',
    native: 'share_native_count',
    copy_link: 'share_copy_link_count',
  }
  const col = channelMap[channel]
  if (!col) return
  await ensureNewsStats(newsId)
  await pool.query(
    `UPDATE news_stats
     SET ${col} = ${col} + 1,
         last_shared_at = CURRENT_TIMESTAMP(3)
     WHERE news_id = ?`,
    [newsId],
  )
}

export async function getNewsStatsOverview() {
  const [[totals]] = await pool.query(
    `SELECT
      COUNT(*) AS total_news,
      COALESCE(SUM(ns.views_count), 0) AS total_views,
      COALESCE(SUM(ns.share_facebook_count + ns.share_whatsapp_count + ns.share_instagram_count + COALESCE(ns.share_twitter_count, 0) + ns.share_native_count + ns.share_copy_link_count), 0) AS total_shares,
      COALESCE(SUM(ns.share_facebook_count), 0) AS total_facebook,
      COALESCE(SUM(ns.share_whatsapp_count), 0) AS total_whatsapp,
      COALESCE(SUM(ns.share_instagram_count), 0) AS total_instagram,
      COALESCE(SUM(ns.share_twitter_count), 0) AS total_twitter,
      COALESCE(SUM(ns.share_native_count), 0) AS total_native,
      COALESCE(SUM(ns.share_copy_link_count), 0) AS total_copy_link,
      COALESCE(SUM(ns.useful_yes_count), 0) AS total_useful_yes,
      COALESCE(SUM(ns.useful_no_count), 0) AS total_useful_no
     FROM news n
     LEFT JOIN news_stats ns ON ns.news_id = n.id`,
  )

  const [topViews] = await pool.query(
    `SELECT n.id, n.title, n.slug, COALESCE(ns.views_count, 0) AS views_count
     FROM news n
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     ORDER BY views_count DESC, n.id DESC
     LIMIT 5`,
  )

  const [topShares] = await pool.query(
    `SELECT
      n.id,
      n.title,
      n.slug,
      COALESCE(ns.share_facebook_count + ns.share_whatsapp_count + ns.share_instagram_count + COALESCE(ns.share_twitter_count, 0) + ns.share_native_count + ns.share_copy_link_count, 0) AS shares_count
     FROM news n
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     ORDER BY shares_count DESC, n.id DESC
     LIMIT 5`,
  )

  return {
    totals,
    topViews,
    topShares,
  }
}

export async function updateNews(id, data, updatedBy = null) {
  const fields = []
  const values = []

  const map = {
    slug: 'slug',
    title: 'title',
    summary: 'summary',
    body: 'body',
    publishedAt: 'published_at',
    categoryId: 'category_id',
    imageUrl: 'image_url',
    isFeatured: 'is_featured',
    status: 'status',
    scheduledAt: 'scheduled_at',
    byline: 'byline',
    coverCaption: 'cover_caption',
    coverCredit: 'cover_credit',
    coverFocal: 'cover_focal',
    highlightText: 'highlight_text',
    seoTitle: 'seo_title',
    seoDescription: 'seo_description',
    relatedIds: 'related_ids',
  }

  for (const [key, col] of Object.entries(map)) {
    if (data[key] !== undefined) {
      fields.push(`${col} = ?`)
      values.push(data[key])
    }
  }

  if (fields.length === 0) return findNewsById(id)

  fields.push('updated_by = ?')
  values.push(updatedBy)
  values.push(id)
  await pool.query(
    `UPDATE news SET ${fields.join(', ')} WHERE id = ?`,
    values,
  )
  return findNewsById(id)
}

export async function deleteNews(id) {
  const [result] = await pool.query('DELETE FROM news WHERE id = ?', [id])
  return result.affectedRows > 0
}

export async function findGalleryByNewsId(newsId) {
  try {
    const [rows] = await pool.query(
      `SELECT image_url, caption, credit FROM news_images WHERE news_id = ? ORDER BY sort_order ASC, id ASC`,
      [newsId],
    )
    return rows.map((r) => ({
      url: r.image_url,
      caption: r.caption || '',
      credit: r.credit || '',
    }))
  } catch {
    const [rows] = await pool.query(
      `SELECT image_url FROM news_images WHERE news_id = ? ORDER BY sort_order ASC, id ASC`,
      [newsId],
    )
    return rows.map((r) => ({
      url: r.image_url,
      caption: '',
      credit: '',
    }))
  }
}

export async function findGalleryUrlsByNewsId(newsId) {
  const items = await findGalleryByNewsId(newsId)
  return items.map((item) => item.url)
}

export async function deleteGalleryByNewsId(newsId) {
  await pool.query('DELETE FROM news_images WHERE news_id = ?', [newsId])
}

export async function insertGalleryImages(newsId, urls) {
  if (!urls?.length) return
  const list = urls
    .map((item) => {
      if (typeof item === 'string') {
        return { url: item.trim(), caption: '', credit: '' }
      }
      const url = String(item?.url || item?.imageUrl || '').trim()
      if (!url) return null
      return {
        url,
        caption: String(item?.caption || '').trim().slice(0, 300),
        credit: String(item?.credit || '').trim().slice(0, 180),
      }
    })
    .filter(Boolean)
  for (let i = 0; i < list.length; i += 1) {
    await pool.query(
      `INSERT INTO news_images (news_id, image_url, caption, credit, sort_order) VALUES (?, ?, ?, ?, ?)`,
      [newsId, list[i].url, list[i].caption, list[i].credit, i],
    )
  }
}

let newsAttachmentsTableReady = null

export async function ensureNewsAttachmentsTable() {
  if (!newsAttachmentsTableReady) {
    newsAttachmentsTableReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS news_attachments (
          id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          news_id INT UNSIGNED NOT NULL,
          label VARCHAR(180) NOT NULL DEFAULT '',
          url VARCHAR(2048) NOT NULL,
          sort_order INT UNSIGNED NOT NULL DEFAULT 0,
          created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
          PRIMARY KEY (id),
          KEY news_attachments_news_idx (news_id),
          CONSTRAINT news_attachments_news_fk FOREIGN KEY (news_id) REFERENCES news (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      )
      .then(() => true)
      .catch((err) => {
        newsAttachmentsTableReady = null
        throw err
      })
  }
  await newsAttachmentsTableReady
}

export async function findAttachmentsByNewsId(newsId) {
  try {
    await ensureNewsAttachmentsTable()
    const [rows] = await pool.query(
      `SELECT id, label, url, sort_order
       FROM news_attachments
       WHERE news_id = ?
       ORDER BY sort_order ASC, id ASC`,
      [newsId],
    )
    return rows.map((r) => ({
      id: String(r.id),
      label: r.label || '',
      url: r.url || '',
    }))
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      console.error('[news] No se pudo crear/leer news_attachments:', err.message)
      return []
    }
    throw err
  }
}

export async function deleteAttachmentsByNewsId(newsId) {
  await ensureNewsAttachmentsTable()
  await pool.query('DELETE FROM news_attachments WHERE news_id = ?', [newsId])
}

export async function insertNewsAttachments(newsId, items) {
  await ensureNewsAttachmentsTable()
  if (!items?.length) return
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const url = String(item?.url || '').trim()
    if (!url) continue
    await pool.query(
      `INSERT INTO news_attachments (news_id, label, url, sort_order) VALUES (?, ?, ?, ?)`,
      [newsId, String(item?.label || '').trim(), url, i],
    )
  }
}

export async function listNewsForAdmin(q = '') {
  const words = q.split(/\s+/).filter(Boolean).map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`)
  const where = words.map(() => "CONCAT_WS(' ', n.title, n.summary, n.body) LIKE ?")
  const [rows] = await pool.query(
    `SELECT n.id, n.slug, n.title, n.summary, n.image_url, n.category_id, n.published_at, n.status,
       n.is_featured, c.name AS category_name,
       COALESCE(ns.views_count, 0) AS views,
       COALESCE(ns.share_facebook_count + ns.share_whatsapp_count + ns.share_instagram_count
         + COALESCE(ns.share_twitter_count, 0) + ns.share_native_count + ns.share_copy_link_count, 0) AS shares,
       COALESCE(ns.useful_yes_count, 0) AS useful_yes,
       COALESCE(ns.useful_no_count, 0) AS useful_no
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     LEFT JOIN news_stats ns ON ns.news_id = n.id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY n.published_at DESC, n.id DESC`,
    words,
  )
  return rows
}

export async function listNewsForTaxonomy() {
  const [rows] = await pool.query(
    `SELECT n.id, n.title, n.summary, n.body, n.category_id,
            c.name AS category_name, c.slug AS category_slug
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     ORDER BY n.id ASC`,
  )
  return rows
}

export async function setNewsCategoryId(newsId, categoryId) {
  await pool.query('UPDATE news SET category_id = ? WHERE id = ?', [categoryId, newsId])
}

export async function listPublishedForSitemap() {
  const [rows] = await pool.query(
    `SELECT n.id, n.slug, n.title, n.published_at, n.updated_at, n.image_url
     FROM news n
     WHERE ${PUBLIC_VISIBLE_SQL}
     ORDER BY n.published_at DESC, n.id DESC`,
  )
  return rows
}

export async function slugExists(slug, excludeId = null) {
  if (excludeId == null) {
    const [rows] = await pool.query(
      'SELECT id FROM news WHERE slug = ? LIMIT 1',
      [slug],
    )
    return rows.length > 0
  }
  const [rows] = await pool.query(
    'SELECT id FROM news WHERE slug = ? AND id != ? LIMIT 1',
    [slug, excludeId],
  )
  return rows.length > 0
}
