const { one } = require('../config/db');
const { HttpError, asyncHandler } = require('../utils/httpError');

const requireAuth = asyncHandler(async (req, res, next) => {
  const uid = req.session && req.session.userId;
  if (!uid) throw new HttpError(401, 'Please sign in to continue.');
  const user = await one(
    `SELECT u.id, u.name, u.email, u.contact, u.address, u.status, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`, [uid]);
  if (!user || user.status !== 'Active') {
    await new Promise((r) => req.session.destroy(r));
    throw new HttpError(401, 'Your session has ended. Please sign in again.');
  }
  req.user = user;
  next();
});

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have permission to perform this action.'));
  next();
};
const ROLES = { ADMIN: 'Administrator', SUPPLIER: 'Farmer/Supplier', DISTRIBUTOR: 'Distributor', BUYER: 'Buyer' };
module.exports = { requireAuth, requireRole, ROLES };
