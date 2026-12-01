const crypto = require('crypto');
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function reference(prefix) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  let s = '';
  for (const b of crypto.randomBytes(5)) s += ALPHABET[b % ALPHABET.length];
  return `${prefix}-${ymd}-${s}`;
}
module.exports = { reference };
