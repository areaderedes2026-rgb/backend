import { pool } from '../config/db.js'
import { PUBLIC_VISIBLE_SQL } from './news.model.js'

export async function ensureNewsStoryTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS news_story_groups (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(12) NOT NULL,
      cover_image_url VARCHAR(2048) NULL,
      type ENUM('auto','manual') NOT NULL DEFAULT 'auto',
      item_count TINYINT UNSIGNED NOT NULL DEFAULT 5,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      starts_at DATE NULL,
      ends_at DATE NULL,
      sort_order INT NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS news_story_group_filters (
      group_id INT UNSIGNED NOT NULL,
      category_id INT NOT NULL,
      PRIMARY KEY (group_id, category_id)
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS news_story_group_items (
      group_id INT UNSIGNED NOT NULL,
      news_id INT NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      PRIMARY KEY (group_id, news_id)
    )
  `)
}

export async function listStoryGroups() {
  await ensureNewsStoryTables()
  const [rows] = await pool.query(
    `SELECT * FROM news_story_groups ORDER BY sort_order ASC, id ASC`,
  )
  return rows
}

export async function findStoryGroupById(id) {
  await ensureNewsStoryTables()
  const [rows] = await pool.query(`SELECT * FROM news_story_groups WHERE id = ? LIMIT 1`, [id])
  return rows[0] ?? null
}

export async function listStoryFilters(groupId) {
  const [rows] = await pool.query(
    `SELECT category_id FROM news_story_group_filters WHERE group_id = ?`,
    [groupId],
  )
  return rows.map((r) => Number(r.category_id))
}

export async function listStoryItemIds(groupId) {
  const [rows] = await pool.query(
    `SELECT news_id, sort_order FROM news_story_group_items WHERE group_id = ? ORDER BY sort_order ASC`,
    [groupId],
  )
  return rows
}

export async function createStoryGroupRow(data) {
  await ensureNewsStoryTables()
  const [result] = await pool.query(
    `INSERT INTO news_story_groups
      (title, cover_image_url, type, item_count, is_active, starts_at, ends_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title,
      data.coverImageUrl || null,
      data.type === 'manual' ? 'manual' : 'auto',
      data.itemCount,
      data.isActive ? 1 : 0,
      data.startsAt || null,
      data.endsAt || null,
      data.sortOrder || 0,
    ],
  )
  return findStoryGroupById(result.insertId)
}

export async function updateStoryGroupRow(id, data) {
  const fields = []
  const values = []
  const map = {
    title: 'title',
    coverImageUrl: 'cover_image_url',
    type: 'type',
    itemCount: 'item_count',
    isActive: 'is_active',
    startsAt: 'starts_at',
    endsAt: 'ends_at',
    sortOrder: 'sort_order',
  }
  for (const [key, col] of Object.entries(map)) {
    if (data[key] === undefined) continue
    if (key === 'isActive') {
      fields.push(`${col} = ?`)
      values.push(data.isActive ? 1 : 0)
    } else if (key === 'type') {
      fields.push(`${col} = ?`)
      values.push(data.type === 'manual' ? 'manual' : 'auto')
    } else {
      fields.push(`${col} = ?`)
      values.push(data[key] ?? null)
    }
  }
  if (!fields.length) return findStoryGroupById(id)
  values.push(id)
  await pool.query(`UPDATE news_story_groups SET ${fields.join(', ')} WHERE id = ?`, values)
  return findStoryGroupById(id)
}

export async function deleteStoryGroupRow(id) {
  const [result] = await pool.query(`DELETE FROM news_story_groups WHERE id = ?`, [id])
  await pool.query(`DELETE FROM news_story_group_filters WHERE group_id = ?`, [id])
  await pool.query(`DELETE FROM news_story_group_items WHERE group_id = ?`, [id])
  return result.affectedRows > 0
}

export async function replaceStoryFilters(groupId, categoryIds) {
  await pool.query(`DELETE FROM news_story_group_filters WHERE group_id = ?`, [groupId])
  const ids = [...new Set((categoryIds || []).map(Number).filter((n) => n > 0))]
  for (const categoryId of ids) {
    await pool.query(
      `INSERT INTO news_story_group_filters (group_id, category_id) VALUES (?, ?)`,
      [groupId, categoryId],
    )
  }
}

export async function replaceStoryItems(groupId, newsIds) {
  await pool.query(`DELETE FROM news_story_group_items WHERE group_id = ?`, [groupId])
  const ids = (newsIds || []).map(Number).filter((n) => n > 0)
  let order = 0
  for (const newsId of ids) {
    await pool.query(
      `INSERT INTO news_story_group_items (group_id, news_id, sort_order) VALUES (?, ?, ?)`,
      [groupId, newsId, order],
    )
    order += 10
  }
}

export async function reorderStoryGroups(ids) {
  let order = 10
  for (const id of ids) {
    await pool.query(`UPDATE news_story_groups SET sort_order = ? WHERE id = ?`, [order, Number(id)])
    order += 10
  }
}

export async function findNewsByCategoryIds(categoryIds, limit = 5) {
  const ids = [...new Set((categoryIds || []).map(Number).filter((n) => n > 0))]
  if (!ids.length) return []
  const placeholders = ids.map(() => '?').join(',')
  const [rows] = await pool.query(
    `SELECT n.id, n.slug, n.title, n.summary, n.published_at, n.image_url, n.category_id,
            c.name AS category_name
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     WHERE ${PUBLIC_VISIBLE_SQL}
       AND (n.category_id IN (${placeholders}) OR EXISTS (
         SELECT 1 FROM news_tags nt WHERE nt.news_id = n.id AND nt.category_id IN (${placeholders})))
     ORDER BY n.published_at DESC, n.id DESC
     LIMIT ?`,
    [...ids, ...ids, limit],
  )
  return rows
}

export async function findNewsByIdsOrdered(ids) {
  const list = (ids || []).map(Number).filter((n) => n > 0)
  if (!list.length) return []
  const placeholders = list.map(() => '?').join(',')
  const [rows] = await pool.query(
    `SELECT n.id, n.slug, n.title, n.summary, n.published_at, n.image_url, n.category_id,
            c.name AS category_name
     FROM news n
     LEFT JOIN categories c ON c.id = n.category_id
     WHERE n.id IN (${placeholders})
       AND ${PUBLIC_VISIBLE_SQL}`,
    list,
  )
  const byId = new Map(rows.map((r) => [Number(r.id), r]))
  return list.map((id) => byId.get(id)).filter(Boolean)
}

export async function findRecentNewsByPrincipal(limitPer = 5) {
  const [cats] = await pool.query(
    `SELECT id, name FROM categories WHERE kind = 'principal' ORDER BY home_order ASC, sort_order ASC`,
  )
  const groups = []
  for (const cat of cats) {
    const items = await findNewsByCategoryIds([cat.id], limitPer)
    if (!items.length) continue
    groups.push({ category: cat, items })
  }
  return groups
}
