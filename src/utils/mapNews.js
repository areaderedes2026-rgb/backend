/**
 * Convierte fila MySQL (snake_case) al formato esperado por el frontend (camelCase).
 */
export function mapNewsRow(row, galleryUrls = [], attachments = [], tags = []) {
  if (!row) return null
  const facebook = Number(row.share_facebook_count || 0)
  const whatsapp = Number(row.share_whatsapp_count || 0)
  const instagram = Number(row.share_instagram_count || 0)
  const twitter = Number(row.share_twitter_count || 0)
  const native = Number(row.share_native_count || 0)
  const copyLink = Number(row.share_copy_link_count || 0)
  const totalShares = facebook + whatsapp + instagram + twitter + native + copyLink
  const galleryItems = Array.isArray(galleryUrls)
    ? galleryUrls.map((item) =>
        typeof item === 'string'
          ? { url: item, caption: '', credit: '' }
          : {
              url: item?.url || item?.imageUrl || '',
              caption: item?.caption || '',
              credit: item?.credit || '',
            },
      ).filter((item) => item.url)
    : []
  let relatedIds = []
  if (row.related_ids) {
    try {
      const parsed = typeof row.related_ids === 'string' ? JSON.parse(row.related_ids) : row.related_ids
      relatedIds = Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      relatedIds = []
    }
  }
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: row.body,
    publishedAt: row.published_at
      ? new Date(row.published_at).toISOString()
      : null,
    status: row.status || 'published',
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at).toISOString() : null,
    byline: row.byline || '',
    coverCaption: row.cover_caption || '',
    coverCredit: row.cover_credit || '',
    coverFocal: row.cover_focal || '',
    highlightText: row.highlight_text || '',
    seoTitle: row.seo_title || '',
    seoDescription: row.seo_description || '',
    relatedIds,
    category: row.category_name ?? 'General',
    categorySlug: row.category_slug || '',
    categoryId:
      row.category_id != null ? String(row.category_id) : null,
    tags: Array.isArray(tags) ? tags : [],
    imageUrl: row.image_url ?? null,
    featured: Boolean(Number(row.is_featured)),
    galleryUrls: galleryItems.map((item) => item.url),
    galleryItems,
    attachments: Array.isArray(attachments) ? attachments : [],
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : undefined,
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : undefined,
    createdBy: row.created_by != null ? String(row.created_by) : null,
    createdByUser:
      row.created_by != null
        ? {
            id: String(row.created_by),
            username: row.creator_username ?? null,
            fullName: row.creator_full_name ?? null,
          }
        : null,
    updatedBy: row.updated_by != null ? String(row.updated_by) : null,
    updatedByUser:
      row.updated_by != null
        ? {
            id: String(row.updated_by),
            username: row.editor_username ?? null,
            fullName: row.editor_full_name ?? null,
          }
        : null,
    stats: {
      views: Number(row.views_count || 0),
      shares: {
        facebook,
        whatsapp,
        instagram,
        twitter,
        native,
        copyLink,
        total: totalShares,
      },
      usefulYes: Number(row.useful_yes_count || 0),
      usefulNo: Number(row.useful_no_count || 0),
      lastViewedAt: row.last_viewed_at
        ? new Date(row.last_viewed_at).toISOString()
        : null,
      lastSharedAt: row.last_shared_at
        ? new Date(row.last_shared_at).toISOString()
        : null,
    },
  }
}

export function mapUserPublic(row) {
  if (!row) return null
  return {
    id: String(row.id),
    username: row.username,
    name: row.full_name,
    fullName: row.full_name,
    role: row.role,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : undefined,
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : undefined,
  }
}
