const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { one, run, tx } = require('../config/db');
const config = require('../config/env');
const users = require('../models/userModel');
const { validate } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');
const { sendResetEmail } = require('../utils/mailer');
const { ensureToken } = require('../middleware/csrf');

const COST = 12;
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', COST); // equalizes timing for unknown emails
const SELF_ROLES = ['Buyer', 'Farmer/Supplier', 'Distributor'];
const publicUser = (u) => u && ({ id: u.id, name: u.name, email: u.email, contact: u.contact, address: u.address, role: u.role });
const regenerate = (req) => new Promise((res, rej) => req.session.regenerate((e) => (e ? rej(e) : res())));

exports.me = asyncHandler(async (req, res) => {
  const csrfToken = ensureToken(req);
  let user = null;
  if (req.session.userId) {
    const u = await users.byId(req.session.userId);
    if (u && u.status === 'Active') user = publicUser(u); else await new Promise((r) => req.session.destroy(r));
  }
  res.json({ user, csrfToken });
});

exports.register = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    name: { label: 'Full name', min: 2, max: 100 }, email: { type: 'email' },
    contact: { label: 'Contact number', max: 30, required: false }, address: { max: 255, required: false },
    role: { type: 'enum', values: SELF_ROLES, label: 'Account role' }, password: { type: 'password' }
  });
  if (req.body.confirm !== undefined && req.body.confirm !== req.body.password) throw new HttpError(422, 'Please correct the highlighted fields.', { confirm: 'Passwords do not match.' });
  if (await one('SELECT id FROM users WHERE email = ?', [d.email])) throw new HttpError(422, 'Please correct the highlighted fields.', { email: 'This email is already registered.' });
  const id = await users.create({ roleName: d.role, name: d.name, email: d.email, hash: await bcrypt.hash(d.password, COST), contact: d.contact, address: d.address });
  await logActivity(req, 'User registered', `${d.name} joined as ${d.role}`, id);
  res.status(201).json({ message: 'Account created. You can sign in now.' });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password, remember } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) throw new HttpError(422, 'Enter your email and password.');
  const u = await users.byEmailWithHash(email.trim().toLowerCase());
  const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) { await logActivity(req, 'Failed login', `Failed sign-in attempt for ${email.slice(0, 100)}`, null); throw new HttpError(401, 'Invalid email or password.'); }
  if (u.status !== 'Active') throw new HttpError(403, 'This account is deactivated. Contact an administrator.');
  await regenerate(req); // prevents session fixation
  req.session.userId = u.id;
  req.session.cookie.maxAge = remember ? 7 * 24 * 3600 * 1000 : 2 * 3600 * 1000;
  const csrfToken = ensureToken(req);
  await run('UPDATE users SET last_login = NOW() WHERE id = ?', [u.id]);
  await logActivity(req, 'User signed in', `${u.name} (${u.role})`, u.id);
  res.json({ user: publicUser(await users.byId(u.id)), csrfToken });
});

exports.logout = asyncHandler(async (req, res) => {
  if (req.session.userId) await logActivity(req, 'User signed out', req.user ? req.user.name : '', req.session.userId);
  await new Promise((r) => req.session.destroy(r));
  res.clearCookie('agri.sid');
  res.json({ message: 'Signed out.' });
});

exports.forgot = asyncHandler(async (req, res) => {
  const d = validate(req.body, { email: { type: 'email' } });
  const u = await users.byEmailWithHash(d.email);
  if (u && u.status === 'Active') {
    const token = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    await run('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [u.id]);
    await run('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))', [u.id, hash]);
    try { await sendResetEmail(u.email, u.name, `${config.appUrl}/reset.html?token=${token}`); } catch (e) { console.error('[mail]', e.message); }
    await logActivity(req, 'Password reset requested', u.email, u.id);
  }
  // Same response either way: do not reveal which emails are registered.
  res.json({ message: 'If that email is registered, a password reset link has been sent.' });
});

exports.reset = asyncHandler(async (req, res) => {
  const d = validate(req.body, { token: { max: 128 }, password: { type: 'password' } });
  const hash = crypto.createHash('sha256').update(d.token).digest('hex');
  await tx(async (conn) => {
    const [[r]] = await conn.execute('SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE', [hash]);
    if (!r) throw new HttpError(400, 'This reset link is invalid or has expired. Please request a new one.');
    await conn.execute('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(d.password, COST), r.user_id]);
    await conn.execute('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [r.id]);
  });
  res.json({ message: 'Password updated. You can sign in now.' });
});

exports.updateProfile = asyncHandler(async (req, res) => {
  const d = validate(req.body, { name: { label: 'Full name', min: 2, max: 100 }, contact: { max: 30, required: false, nullable: true }, address: { max: 255, required: false, nullable: true } });
  await run('UPDATE users SET name=?, contact=?, address=? WHERE id=?', [d.name, d.contact ?? null, d.address ?? null, req.user.id]);
  await logActivity(req, 'Profile updated', req.user.email);
  res.json({ user: publicUser(await users.byId(req.user.id)) });
});

exports.changePassword = asyncHandler(async (req, res) => {
  const d = validate(req.body, { current: { label: 'Current password', type: 'string', max: 72 }, password: { type: 'password' } });
  const u = await users.byEmailWithHash(req.user.email);
  if (!(await bcrypt.compare(d.current, u.password_hash))) throw new HttpError(422, 'Please correct the highlighted fields.', { current: 'Current password is incorrect.' });
  await run('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(d.password, COST), req.user.id]);
  await logActivity(req, 'Password changed', req.user.email);
  res.json({ message: 'Password changed.' });
});
