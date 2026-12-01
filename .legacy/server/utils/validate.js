const { HttpError } = require('./httpError');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * validate(input, schema) -> cleaned object, or throws 422 with per-field errors.
 * Rule: { type: 'string'|'email'|'password'|'number'|'int'|'enum'|'bool'|'date', label, required, min, max, values, nullable, default }
 */
function validate(input, schema) {
  const out = {}, errors = {};
  input = input || {};
  for (const [key, r] of Object.entries(schema)) {
    const label = r.label || key;
    let val = input[key];
    if (typeof val === 'string') val = r.type === 'password' ? val : val.trim();
    const empty = val === undefined || val === null || val === '';
    if (empty) {
      if (r.required === false) { if ('default' in r) out[key] = r.default; else if (r.nullable) out[key] = null; continue; }
      errors[key] = `${label} is required.`; continue;
    }
    switch (r.type || 'string') {
      case 'string':
        if (typeof val !== 'string') { errors[key] = `${label} is invalid.`; break; }
        if (r.min && val.length < r.min) { errors[key] = `${label} must be at least ${r.min} characters.`; break; }
        if (val.length > (r.max || 255)) { errors[key] = `${label} must be at most ${r.max || 255} characters.`; break; }
        out[key] = val; break;
      case 'email':
        if (typeof val !== 'string' || !EMAIL_RE.test(val) || val.length > 150) errors[key] = 'Enter a valid email address.';
        else out[key] = val.toLowerCase();
        break;
      case 'password':
        if (typeof val !== 'string' || val.length < 8) errors[key] = 'Password must be at least 8 characters.';
        else if (val.length > 72) errors[key] = 'Password must be at most 72 characters.';
        else if (!/[A-Za-z]/.test(val) || !/\d/.test(val)) errors[key] = 'Password must contain at least one letter and one number.';
        else out[key] = val;
        break;
      case 'number': case 'int': {
        const n = typeof val === 'number' ? val : Number(val);
        if (!Number.isFinite(n)) { errors[key] = `${label} must be a number.`; break; }
        if (r.type === 'int' && !Number.isInteger(n)) { errors[key] = `${label} must be a whole number.`; break; }
        if (r.min !== undefined && n < r.min) { errors[key] = `${label} must be at least ${r.min}.`; break; }
        if (r.max !== undefined && n > r.max) { errors[key] = `${label} must be at most ${r.max}.`; break; }
        out[key] = r.type === 'int' ? n : Math.round(n * 100) / 100; break;
      }
      case 'enum':
        if (!r.values.includes(val)) errors[key] = `${label} is invalid.`; else out[key] = val;
        break;
      case 'bool':
        out[key] = val === true || val === 'true' || val === '1' || val === 1; break;
      case 'date':
        if (typeof val !== 'string' || !DATE_RE.test(val) || isNaN(Date.parse(val))) errors[key] = `${label} must be a valid date (YYYY-MM-DD).`;
        else out[key] = val;
        break;
      default: errors[key] = `${label} is invalid.`;
    }
  }
  if (Object.keys(errors).length) throw new HttpError(422, 'Please correct the highlighted fields.', errors);
  return out;
}

const pageParams = (q, defLimit = 10) => {
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || defLimit));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  return { page, limit, offset: (page - 1) * limit };
};
const like = (s) => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;
const pageResult = (data, total, { page, limit }, extra = {}) => ({ data, total, page, pages: Math.max(1, Math.ceil(total / limit)), ...extra });

module.exports = { validate, pageParams, like, pageResult };
