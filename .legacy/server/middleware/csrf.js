const crypto = require('crypto');
const { HttpError } = require('../utils/httpError');

// Synchronizer-token CSRF protection: token lives in the server session and must be echoed in X-CSRF-Token.
function ensureToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  return req.session.csrf;
}
function verifyCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = req.get('X-CSRF-Token') || '';
  const real = req.session && req.session.csrf;
  if (!real || sent.length !== real.length || !crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(real))) {
    return next(new HttpError(403, 'Security token missing or expired. Please refresh the page and try again.'));
  }
  next();
}
module.exports = { ensureToken, verifyCsrf };
