const { rows, one, run } = require('../config/db');
const inventory = require('./inventoryModel');
const { HttpError } = require('../utils/httpError');
const { like } = require('../utils/validate');
const { ROLES } = require('../middleware/auth');

const STATUSES = ['Pending', 'Confirmed', 'Processing', 'Ready for Distribution', 'In Transit', 'Delivered', 'Cancelled'];
// Statuses reachable through the orders API. In Transit / Delivered are driven by the distribution module.
const FLOW = { 'Pending': ['Confirmed', 'Cancelled'], 'Confirmed': ['Processing', 'Cancelled'], 'Processing': ['Ready for Distribution', 'Cancelled'], 'Ready for Distribution': ['Cancelled'] };

const FROM = `FROM orders o JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.supplier_id
  LEFT JOIN distributions d ON d.order_id = o.id LEFT JOIN users dist ON dist.id = d.distributor_id`;
const COLS = `o.id, o.reference, o.status, o.total_amount, o.delivery_address, o.notes, o.created_at, o.updated_at, o.delivered_at,
  o.buyer_id, b.name AS buyer, o.supplier_id, s.name AS supplier,
  d.id AS distribution_id, d.reference AS distribution_ref, d.status AS distribution_status, d.distributor_id, dist.name AS distributor`;

function scope(user) {
  switch (user.role) {
    case ROLES.ADMIN: return { sql: '1=1', params: [] };
    case ROLES.SUPPLIER: return { sql: 'o.supplier_id = ?', params: [user.id] };
    case ROLES.BUYER: return { sql: 'o.buyer_id = ?', params: [user.id] };
    case ROLES.DISTRIBUTOR: return { sql: `((o.status = 'Ready for Distribution' AND d.id IS NULL) OR d.distributor_id = ?)`, params: [user.id] };
    default: return { sql: '1=0', params: [] };
  }
}

async function list(user, q, { limit, offset }) {
  const sc = scope(user);
  const w = [sc.sql], p = [...sc.params];
  if (q.q) { w.push('(o.reference LIKE ? OR b.name LIKE ? OR s.name LIKE ?)'); p.push(like(q.q), like(q.q), like(q.q)); }
  if (STATUSES.includes(q.status)) { w.push('o.status = ?'); p.push(q.status); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.from || '')) { w.push('DATE(o.created_at) >= ?'); p.push(q.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.to || '')) { w.push('DATE(o.created_at) <= ?'); p.push(q.to); }
  if (user.role === ROLES.ADMIN && Number(q.supplier)) { w.push('o.supplier_id = ?'); p.push(Number(q.supplier)); }
  const where = 'WHERE ' + w.join(' AND ');
  const total = (await one(`SELECT COUNT(*) c ${FROM} ${where}`, p)).c;
  const data = await rows(`SELECT ${COLS} ${FROM} ${where} ORDER BY o.created_at DESC, o.id DESC LIMIT ${limit} OFFSET ${offset}`, p);
  const sum = await rows(`SELECT o.status, COUNT(*) c ${FROM} WHERE ${sc.sql} GROUP BY o.status`, sc.params);
  return { data, total, summary: Object.fromEntries(sum.map((s) => [s.status, s.c])) };
}

async function detail(user, id) {
  const sc = scope(user);
  const o = await one(`SELECT ${COLS} ${FROM} WHERE o.id = ? AND ${sc.sql}`, [id, ...sc.params]);
  if (!o) return null;
  o.items = await rows('SELECT id, product_id, product_name, unit, unit_price, quantity, subtotal FROM order_items WHERE order_id = ? ORDER BY id', [id]);
  o.history = await rows(`SELECT h.status, h.note, h.created_at, u.name AS user FROM order_status_history h LEFT JOIN users u ON u.id = h.user_id WHERE h.order_id = ? ORDER BY h.id`, [id]);
  if (o.distribution_id) o.tracking = await rows(`SELECT t.status, t.note, t.created_at, u.name AS user FROM distribution_tracking t LEFT JOIN users u ON u.id = t.user_id WHERE t.distribution_id = ? ORDER BY t.id`, [o.distribution_id]);
  return o;
}

const addHistory = (conn, orderId, status, note, userId) => run('INSERT INTO order_status_history (order_id,status,note,user_id) VALUES (?,?,?,?)', [orderId, status, note || null, userId], conn);

/**
 * Moves an order to a new status inside the caller's transaction, keeping inventory in sync:
 *  - Confirmed  : deducts stock (fails with 409 if any product lacks stock — nothing is changed)
 *  - Cancelled  : restores previously deducted stock
 * `internal` allows the distribution module to set In Transit / Delivered / Cancelled(return).
 */
async function transition(conn, orderId, target, { userId, note, internal = false }) {
  const o = await one('SELECT id, reference, status, stock_deducted FROM orders WHERE id = ? FOR UPDATE', [orderId], conn);
  if (!o) throw new HttpError(404, 'Order not found.');
  if (!internal && !(FLOW[o.status] || []).includes(target)) throw new HttpError(409, `An order that is “${o.status}” cannot be changed to “${target}”.`);
  const items = await rows('SELECT product_id, quantity FROM order_items WHERE order_id = ? ORDER BY product_id', [orderId], conn);
  if (target === 'Confirmed' && !o.stock_deducted) {
    for (const it of items) await inventory.applyChange(conn, it.product_id, -it.quantity, 'order_deduct', { reference: o.reference, note: 'Order confirmed', userId });
    await run('UPDATE orders SET stock_deducted = 1 WHERE id = ?', [orderId], conn);
  }
  if (target === 'Cancelled' && o.stock_deducted) {
    for (const it of items) await inventory.applyChange(conn, it.product_id, it.quantity, 'order_restore', { reference: o.reference, note: 'Order cancelled / returned', userId });
    await run('UPDATE orders SET stock_deducted = 0 WHERE id = ?', [orderId], conn);
  }
  await run("UPDATE orders SET status = ?, delivered_at = IF(? = 'Delivered', NOW(), NULL) WHERE id = ?", [target, target, orderId], conn);
  await addHistory(conn, orderId, target, note, userId);
  return o;
}
module.exports = { STATUSES, FLOW, list, detail, transition, addHistory, scope };
