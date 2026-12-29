import { pool } from '../config/db.js'

export async function inTransaction(task) {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const result = await task(conn)
    await conn.commit()
    return result
  } catch (error) {
    await conn.rollback()
    throw error
  } finally {
    conn.release()
  }
}
