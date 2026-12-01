const bcrypt = require('bcryptjs');
const users = require('../models/userModel');
const { one, run } = require('../config/db');
const { validate, pageParams, pageResult } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');
const { ROLES } = require('../middleware/auth');

const ALL_ROLES = Object.values(ROLES);

exports.list = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query);
  const r = await users.list({ q: req.query.q, role: ALL_ROLES.includes(req.query.role) ? req.query.role : '', status: ['Active', 'Inactive'].includes(req.query.status) ? req.query.status : '', ...pg });
  res.json(pageResult(r.data, r.total, pg, { summary: r.summary }));
});

// Lightweight active-user list for dropdowns (e.g. assigning distributors / choosing suppliers).
exports.options = asyncHandler(async (req, res) => {
  const role = req.query.role;
  if (![ROLES.DISTRIBUTOR, ROLES.SUPPLIER].includes(role)) throw new HttpError(422, 'Invalid role filter.');
  if (req.user.role === ROLES.DISTRIBUTOR && role !== ROLES.DISTRIBUTOR) throw new HttpError(403, 'You do not have permission to perform this action.');
  const r = await users.list({ role, status: 'Active', limit: 100, offset: 0 });
  res.json({ data: r.data.map((u) => ({ id: u.id, name: u.name })) });
});

exports.get = asyncHandler(async (req, res) => {
  const u = await users.byId(req.params.id);
  if (!u) throw new HttpError(404, 'User not found.');
  res.json({ data: u });
});

exports.create = asyncHandler(async (req, res) => {
  const d = validate(req.body, { name: { min: 2, max: 100, label: 'Full name' }, email: { type: 'email' }, contact: { max: 30, required: false }, address: { max: 255, required: false },
    role: { type: 'enum', values: ALL_ROLES }, password: { type: 'password' } });
  if (await one('SELECT id FROM users WHERE email = ?', [d.email])) throw new HttpError(422, 'Please correct the highlighted fields.', { email: 'This email is already registered.' });
  const id = await users.create({ roleName: d.role, name: d.name, email: d.email, hash: await bcrypt.hash(d.password, 12), contact: d.contact, address: d.address });
  await logActivity(req, 'User created', `${d.name} (${d.role})`);
  res.status(201).json({ data: await users.byId(id) });
});

exports.update = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const target = await users.byId(id);
  if (!target) throw new HttpError(404, 'User not found.');
  const d = validate(req.body, { name: { min: 2, max: 100, label: 'Full name' }, contact: { max: 30, required: false, nullable: true }, address: { max: 255, required: false, nullable: true },
    role: { type: 'enum', values: ALL_ROLES }, status: { type: 'enum', values: ['Active', 'Inactive'] }, password: { type: 'password', required: false } });
  const losingAdmin = target.role === ROLES.ADMIN && target.status === 'Active' && (d.role !== ROLES.ADMIN || d.status !== 'Active');
  if (id === req.user.id && (d.role !== target.role || d.status !== 'Active')) throw new HttpError(422, 'You cannot change your own role or deactivate your own account.');
  if (losingAdmin && (await users.activeAdminCount()) <= 1) throw new HttpError(422, 'At least one active administrator is required.');
  await run('UPDATE users SET name=?, contact=?, address=?, role_id=?, status=? WHERE id=?', [d.name, d.contact ?? null, d.address ?? null, await users.roleId(d.role), d.status, id]);
  if (d.password) await run('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(d.password, 12), id]);
  await logActivity(req, 'User updated', `${target.email} → ${d.role}, ${d.status}${d.password ? ', password reset' : ''}`);
  res.json({ data: await users.byId(id) });
});
