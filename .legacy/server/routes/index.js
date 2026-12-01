const express = require('express');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireRole, ROLES } = require('../middleware/auth');
const { productImage } = require('../middleware/upload');
const auth = require('../controllers/authController');
const usersC = require('../controllers/userController');
const cats = require('../controllers/categoryController');
const prods = require('../controllers/productController');
const inv = require('../controllers/inventoryController');
const ord = require('../controllers/orderController');
const dist = require('../controllers/distributionController');
const rep = require('../controllers/reportController');
const pub = require('../controllers/publicController');

const { ADMIN, SUPPLIER, DISTRIBUTOR, BUYER } = ROLES;
const limiter = (windowMin, max, message, skipOk) => rateLimit({ windowMs: windowMin * 60 * 1000, max, skipSuccessfulRequests: !!skipOk, standardHeaders: true, legacyHeaders: false, message: { error: message } });
const loginLimiter = limiter(15, 10, 'Too many sign-in attempts. Please wait 15 minutes and try again.', true);
const sensitiveLimiter = limiter(60, 10, 'Too many requests. Please try again later.');
const registerLimiter = limiter(60, 20, 'Too many registrations from this network. Please try again later.');

const r = express.Router();
r.use(limiter(1, 300, 'Too many requests. Please slow down.'));

// ---- public / auth ----
r.get('/auth/me', auth.me);
r.post('/auth/register', registerLimiter, auth.register);
r.post('/auth/login', loginLimiter, auth.login);
r.post('/auth/logout', auth.logout);
r.post('/auth/forgot', sensitiveLimiter, auth.forgot);
r.post('/auth/reset', sensitiveLimiter, auth.reset);
r.get('/public/products', pub.products);
r.get('/public/categories', pub.categories);
r.get('/public/stats', pub.stats);

// ---- everything below requires a signed-in, active user ----
r.use(requireAuth);
r.put('/auth/profile', auth.updateProfile);
r.put('/auth/password', sensitiveLimiter, auth.changePassword);
r.get('/notifications', rep.notifications);
r.get('/units', prods.units);
r.get('/categories', cats.list);

// users (admin)
r.get('/users/options', requireRole(ADMIN, DISTRIBUTOR), usersC.options);
r.get('/users', requireRole(ADMIN), usersC.list);
r.post('/users', requireRole(ADMIN), usersC.create);
r.get('/users/:id', requireRole(ADMIN), usersC.get);
r.put('/users/:id', requireRole(ADMIN), usersC.update);
r.get('/activity', requireRole(ADMIN), rep.activity);

// categories (admin)
r.post('/categories', requireRole(ADMIN), cats.create);
r.put('/categories/:id', requireRole(ADMIN), cats.update);
r.delete('/categories/:id', requireRole(ADMIN), cats.remove);

// products
r.get('/products', requireRole(ADMIN, SUPPLIER), prods.list);
r.get('/products/:id', requireRole(ADMIN, SUPPLIER), prods.get);
r.post('/products', requireRole(ADMIN, SUPPLIER), productImage, prods.create);
r.put('/products/:id', requireRole(ADMIN, SUPPLIER), productImage, prods.update);
r.delete('/products/:id', requireRole(ADMIN, SUPPLIER), prods.remove);

// inventory
r.get('/inventory', requireRole(ADMIN, SUPPLIER), inv.list);
r.get('/inventory/transactions', requireRole(ADMIN, SUPPLIER), inv.transactions);
r.post('/inventory/:id/adjust', requireRole(ADMIN, SUPPLIER), inv.adjust);

// orders
r.get('/orders', ord.list);
r.post('/orders', requireRole(BUYER), ord.create);
r.get('/orders/:id', ord.get);
r.put('/orders/:id', requireRole(ADMIN, BUYER), ord.update);
r.patch('/orders/:id/status', requireRole(ADMIN, SUPPLIER, BUYER), ord.setStatus);

// distribution
r.get('/distributions', requireRole(ADMIN, DISTRIBUTOR, SUPPLIER), dist.list);
r.post('/distributions', requireRole(ADMIN, DISTRIBUTOR), dist.create);
r.put('/distributions/:id', requireRole(ADMIN), dist.reassign);
r.patch('/distributions/:id/status', requireRole(ADMIN, DISTRIBUTOR), dist.setStatus);

// reports
r.get('/reports/summary', requireRole(ADMIN, SUPPLIER, DISTRIBUTOR), rep.summary);
r.get('/reports/dashboard', requireRole(ADMIN, SUPPLIER, DISTRIBUTOR), rep.dashboardExtras);
r.get('/reports/export', requireRole(ADMIN, SUPPLIER, DISTRIBUTOR), rep.exportCsv);

module.exports = r;
