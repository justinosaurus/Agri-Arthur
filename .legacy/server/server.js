const config = require('./config/env');
const app = require('./app');
const { pool } = require('./config/db');

(async () => {
  try {
    await pool.query('SELECT 1');
  } catch (e) {
    console.error(`\n[database] Cannot connect to MySQL at ${config.db.host}:${config.db.port} (${e.code || e.message}).\nCheck your .env settings and that MySQL is running and the schema is imported (npm run db:init).\n`);
    process.exit(1);
  }
  const server = app.listen(config.port, () => console.log(`AgriDistribute running at ${config.appUrl} (port ${config.port}, ${config.env})`));
  const stop = () => server.close(() => pool.end().then(() => process.exit(0)));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
})();
