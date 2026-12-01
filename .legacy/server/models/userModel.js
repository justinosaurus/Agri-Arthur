const { rows, one, run } = require('../config/db');
const { like } = require('../utils/validate');

const BASE = `SELECT u.id, u.name, u.email, u.contact, u.address, u.status, u.last_login, u.created_at, r.name AS role
                FROM users u JOIN roles r ON r.id = u.role_id`;
const byId = (id, conn) => one(`${BASE} WHERE u.id = ?`, [id], conn);
const byEmailWithHash = (email) => one(`SELECT u.id, u.name, u.email, u.status, u.password_hash, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = ?`, [email]);
const roleId = async (name) => (await one('SELECT id FROM roles WHERE name = ?', [name]))?.id;

async function list({ q, role, status, limit, offset }) {
  const w = [], p = [];
  if (q) { w.push('(u.name LIKE ? OR u.email LIKE ? OR u.contact LIKE ?)'); p.push(like(q), like(q), like(q)); }
  if (role) { w.push('r.name = ?'); p.push(role); }
  if (status) { w.push('u.status = ?'); p.push(status); }
  const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const total = (await one(`SELECT COUNT(*) c FROM users u JOIN roles r ON r.id=u.role_id ${where}`, p)).c;
  const data = await rows(`${BASE} ${where} ORDER BY u.created_at DESC, u.id DESC LIMIT ${limit} OFFSET ${offset}`, p);
  const summary = await rows('SELECT r.name role, COUNT(u.id) c FROM roles r LEFT JOIN users u ON u.role_id=r.id GROUP BY r.name');
  return { data, total, summary: Object.fromEntries(summary.map((s) => [s.role, s.c])) };
}
async function create({ roleName, name, email, hash, contact, address, status = 'Active' }) {
  const res = await run('INSERT INTO users (role_id,name,email,password_hash,contact,address,status) VALUES (?,?,?,?,?,?,?)',
    [await roleId(roleName), name, email, hash, contact || null, address || null, status]);
  return res.insertId;
}
const activeAdminCount = async () => (await one(`SELECT COUNT(*) c FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='Administrator' AND u.status='Active'`)).c;
module.exports = { byId, byEmailWithHash, roleId, list, create, activeAdminCount };
