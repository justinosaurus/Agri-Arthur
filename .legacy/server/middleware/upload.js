const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { HttpError } = require('../utils/httpError');

const DIR = path.join(__dirname, '..', '..', 'uploads', 'products');
fs.mkdirSync(DIR, { recursive: true });
const MAX = 3 * 1024 * 1024;

// Memory storage: we inspect the real file signature before anything touches the disk.
const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1, fields: 20 } }).single('image');

function detectType(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

// Parses the optional image, validates it and stores it. Sets req.newImage = '/uploads/products/<file>' or null.
function productImage(req, res, next) {
  parser(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(422, 'Image is too large. Maximum size is 3 MB.', { image: 'Image must be 3 MB or smaller.' }));
      return next(new HttpError(400, 'Upload failed. Please try a different image.'));
    }
    req.newImage = null;
    if (!req.file) return next();
    const type = detectType(req.file.buffer);
    if (!type) return next(new HttpError(422, 'Only JPG, PNG or WEBP images are allowed.', { image: 'Only JPG, PNG or WEBP images are allowed.' }));
    const name = crypto.randomBytes(16).toString('hex') + '.' + type;
    fs.writeFile(path.join(DIR, name), req.file.buffer, { mode: 0o644 }, (e) => {
      if (e) return next(e);
      req.newImage = '/uploads/products/' + name;
      next();
    });
  });
}
function removeImage(publicPath) {
  if (!publicPath || !publicPath.startsWith('/uploads/products/')) return;
  const file = path.join(DIR, path.basename(publicPath));
  fs.unlink(file, () => {});
}
module.exports = { productImage, removeImage };
