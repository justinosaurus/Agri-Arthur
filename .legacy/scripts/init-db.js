// Imports database/schema.sql using the credentials in .env  ->  npm run db:init
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config();

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1', port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', multipleStatements: true
  });
  let sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
  const db = process.env.DB_NAME || 'agri_distribution';
  if (!/^[A-Za-z0-9_]+$/.test(db)) throw new Error('DB_NAME may only contain letters, numbers and underscores.');
  sql = sql.replace(/agri_distribution/g, db);
  await conn.query(sql);
  await conn.end();
  console.log(`Database "${db}" is ready (tables created, roles and categories seeded).\nNext: npm run create-admin`);
})().catch((e) => { console.error('Database setup failed:', e.message); process.exit(1); });
