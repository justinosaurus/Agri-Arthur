const mysql = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  host: config.db.host, port: config.db.port, user: config.db.user,
  password: config.db.password, database: config.db.database,
  waitForConnections: true, connectionLimit: 10,
  decimalNumbers: true, dateStrings: true, charset: 'utf8mb4'
});
pool.pool.on('connection', (c) => c.query(`SET time_zone = '${config.db.timezone.replace(/[^+\-0-9:]/g, '')}'`));

// Prepared-statement helpers. `conn` is optional (pass a transaction connection).
const rows = async (sql, params = [], conn = pool) => (await conn.execute(sql, params))[0];
const one = async (sql, params = [], conn = pool) => (await rows(sql, params, conn))[0] || null;
const run = async (sql, params = [], conn = pool) => (await conn.execute(sql, params))[0];

async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    conn.release();
  }
}
module.exports = { pool, rows, one, run, tx };
