export function mapCategoryRow(row) {
  if (!row) return null
  return {
    id: String(row.id),
    name: row.name,
    slug: row.slug,
    kind: row.kind === 'principal' ? 'principal' : 'tag',
    showOnHome: Boolean(Number(row.show_on_home)),
    homeOrder: Number(row.home_order) || 0,
    sortOrder: Number(row.sort_order) || 0,
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString()
      : undefined,
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : undefined,
  }
}
