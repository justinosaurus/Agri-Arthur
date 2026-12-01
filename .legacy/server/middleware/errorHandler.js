const { HttpError } = require('../utils/httpError');
const config = require('../config/env');

function notFound(req, res, next) { next(new HttpError(404, 'Resource not found.')); }
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, errors: err.errors });
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body.' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large.' });
  if (err && err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That record already exists.' });
  if (err && (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_NO_REFERENCED_ROW_2')) return res.status(409).json({ error: 'This record is linked to other records and cannot be changed this way.' });
  if (err && (err.code === 'ECONNREFUSED' || err.code === 'PROTOCOL_CONNECTION_LOST')) return res.status(503).json({ error: 'Database is unavailable. Please try again shortly.' });
  console.error('[error]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Something went wrong on the server.', ...(config.isProd ? {} : { detail: err && err.message }) });
}
module.exports = { notFound, errorHandler };
