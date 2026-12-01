require('dotenv').config();
const e = process.env;
const config = {
  env: e.NODE_ENV || 'development',
  port: parseInt(e.PORT, 10) || 3000,
  appUrl: e.APP_URL || 'http://localhost:3000',
  db: {
    host: e.DB_HOST || '127.0.0.1',
    port: parseInt(e.DB_PORT, 10) || 3306,
    user: e.DB_USER || 'root',
    password: e.DB_PASSWORD || '',
    database: e.DB_NAME || 'agri_distribution',
    timezone: e.DB_TIMEZONE || '+08:00'
  },
  sessionSecret: e.SESSION_SECRET || '',
  cookieSecure: e.COOKIE_SECURE === 'true',
  trustProxy: e.TRUST_PROXY === 'true',
  smtp: { host: e.SMTP_HOST, port: parseInt(e.SMTP_PORT, 10) || 587, user: e.SMTP_USER, pass: e.SMTP_PASS, from: e.SMTP_FROM || 'AgriDistribute <no-reply@localhost>' }
};
config.isProd = config.env === 'production';
if (!config.sessionSecret || config.sessionSecret === 'change-me' || config.sessionSecret.length < 24) {
  console.error('\n[config] SESSION_SECRET is missing or too weak. Copy .env.example to .env and set a long random value.\n');
  process.exit(1);
}
module.exports = config;
