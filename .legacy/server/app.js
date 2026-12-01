const path = require('path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const config = require('./config/env');
const { pool, one } = require('./config/db');
const routes = require('./routes');
const { verifyCsrf } = require('./middleware/csrf');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const ROOT = path.join(__dirname, '..');
const app = express();
if (config.trustProxy) app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'], fontSrc: ["'self'"], connectSrc: ["'self'"],
      objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
      ...(config.isProd && config.cookieSecure ? { upgradeInsecureRequests: [] } : {})
    }
  },
  hsts: config.isProd && config.cookieSecure
}));

const store = new MySQLStore({ clearExpired: true, checkExpirationInterval: 15 * 60 * 1000, createDatabaseTable: true }, pool);
app.use(session({
  name: 'agri.sid', secret: config.sessionSecret, store, resave: false, saveUninitialized: false, rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, maxAge: 2 * 60 * 60 * 1000 }
}));

app.use('/api', express.json({ limit: '100kb' }), (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, verifyCsrf, routes);
app.use('/api', notFound);

// Server-side page guard: protected HTML is never served to signed-out users or the wrong role.
const PROTECTED = { '/dashboard.html': 'staff', '/page.html': 'staff', '/reports.html': 'staff', '/marketplace.html': 'buyer' };
app.use(async (req, res, next) => {
  const rule = PROTECTED[req.path];
  if (!rule) return next();
  try {
    const u = req.session.userId && await one(`SELECT r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.status = 'Active'`, [req.session.userId]);
    if (!u) return res.redirect('/login.html');
    if ((rule === 'buyer') !== (u.role === 'Buyer')) return res.redirect(u.role === 'Buyer' ? '/marketplace.html' : '/dashboard.html');
    res.set('Cache-Control', 'no-store');
    next();
  } catch (e) { next(e); }
});

app.use('/vendor/bootstrap', express.static(path.join(ROOT, 'node_modules/bootstrap/dist')));
app.use('/vendor/bootstrap-icons', express.static(path.join(ROOT, 'node_modules/bootstrap-icons/font')));
app.use('/vendor/chartjs', express.static(path.join(ROOT, 'node_modules/chart.js/dist')));
app.use('/uploads', express.static(path.join(ROOT, 'uploads'), { dotfiles: 'deny', index: false, maxAge: '7d', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') }));
app.use(express.static(path.join(ROOT, 'public'), { dotfiles: 'deny' }));

app.use((req, res) => res.status(404).sendFile(path.join(ROOT, 'public', '404.html')));
app.use(errorHandler);
module.exports = app;
