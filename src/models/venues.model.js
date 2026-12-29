import { pool } from '../config/db.js'
import { inTransaction } from '../utils/transaction.js'

/** Gastronomía y Hospedajes guardan sus locales en una sola fila de cada tabla. */
const TABLES = { gastronomia: 'gastronomic_catalog_content', hospedajes: 'lodging_catalog_content' }

const parse = (value) => {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : value
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

const read = (row) => ({ venues: parse(row?.venues_json), categories: parse(row?.categories_json) })

export async function readVenues(kind) {
  const [rows] = await pool.query(`SELECT venues_json, categories_json FROM ${TABLES[kind]} WHERE id = 1`)
  return read(rows[0])
}

/** Cambia la lista con la fila tomada: dos personas guardando a la vez no se pisan. */
export function changeVenues(kind, change) {
  const table = TABLES[kind]
  return inTransaction(async (conn) => {
    // Crea la fila si falta y la deja tomada desde el principio (con INSERT IGNORE dos guardados juntos se trababan).
    await conn.query(
      `INSERT INTO ${table} (id, intro_paragraphs_json, highlights_json, categories_json, venues_json)
       VALUES (1, '[]', '[]', '[]', '[]') ON DUPLICATE KEY UPDATE id = id`,
    )
    const [rows] = await conn.query(`SELECT venues_json, categories_json FROM ${table} WHERE id = 1 FOR UPDATE`)
    const { venues, categories, result } = change(read(rows[0]))
    await conn.query(`UPDATE ${table} SET venues_json = ?, categories_json = ? WHERE id = 1`, [JSON.stringify(venues), JSON.stringify(categories)])
    return result
  })
}
