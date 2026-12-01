const { rows, one, run, tx } = require('../config/db');
const orders = require('../models/orderModel');
const { validate, pageParams, pageResult, like } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');
const { reference } = require('../utils/reference');
const { ROLES } = require('../middleware/auth');

const STATUSES = ['Assigned', 'In Transit', 'Delivered', 'Failed', 'Returned'];
const DFLOW = { 'Assigned': ['In Transit', 'Returned'], 'In Transit': ['Delivered', 'Failed'], 'Failed': ['In Transit', 'Returned'] };
const FROM = `FROM distributions d JOIN orders o ON o.id = d.order_id JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.supplier_id JOIN users u ON u.id = d.distributor_id`;
const COLS = `d.id, d.reference, d.status, d.destination, d.assigned_at, d.delivered_at, d.distributor_id, u.name AS distributor,
  o.id AS order_id, o.reference AS order_ref, o.status AS order_status, o.total_amount, b.name AS buyer, s.name AS supplier`;

function scope(user) {
  if (user.role === ROLES.ADMIN) return { sql: '1=1', params: [] };
  if (user.role === ROLES.DISTRIBUTOR) return { sql: 'd.distributor_id = ?', params: [user.id] };
  if (user.role === ROLES.SUPPLIER) return { sql: 'o.supplier_id = ?', params: [user.id] };
  return { sql: '1=0', params: [] };
}
const track = (conn, id, status, note, userId) => run('INSERT INTO distribution_tracking (distribution_id,status,note,user_id) VALUES (?,?,?,?)', [id, status, note || null, userId], conn);
const getOne = (user, id) => { const sc = scope(user); return one(`SELECT ${COLS} ${FROM} WHERE d.id = ? AND ${sc.sql}`, [id, ...sc.params]); };

exports.list = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query);
  const sc = scope(req.user), w = [sc.sql], p = [...sc.params], q = req.query;
  if (q.q) { w.push('(d.reference LIKE ? OR o.reference LIKE ? OR b.name LIKE ? OR d.destination LIKE ?)'); p.push(like(q.q), like(q.q), like(q.q), like(q.q)); }
  if (STATUSES.includes(q.status)) { w.push('d.status = ?'); p.push(q.status); }
  if (req.user.role === ROLES.ADMIN && Number(q.distributor)) { w.push('d.distributor_id = ?'); p.push(Number(q.distributor)); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.from || '')) { w.push('DATE(d.assigned_at) >= ?'); p.push(q.from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.to || '')) { w.push('DATE(d.assigned_at) <= ?'); p.push(q.to); }
  const where = 'WHERE ' + w.join(' AND ');
  const total = (await one(`SELECT COUNT(*) c ${FROM} ${where}`, p)).c;
  const data = await rows(`SELECT ${COLS} ${FROM} ${where} ORDER BY d.assigned_at DESC, d.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`, p);
  const sum = await rows(`SELECT d.status, COUNT(*) c ${FROM} WHERE ${sc.sql} GROUP BY d.status`, sc.params);
  res.json(pageResult(data, total, pg, { summary: Object.fromEntries(sum.map((s) => [s.status, s.c])) }));
});

exports.create = asyncHandler(async (req, res) => {
  const d = validate(req.body, { order_id: { type: 'int', min: 1, label: 'Order' }, distributor_id: { type: 'int', min: 1, label: 'Distributor', required: req.user.role === ROLES.ADMIN } });
  const distributorId = req.user.role === ROLES.DISTRIBUTOR ? req.user.id : d.distributor_id;
  const dist = await one(`SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND r.name = 'Distributor' AND u.status = 'Active'`, [distributorId]);
  if (!dist) throw new HttpError(422, 'Please correct the highlighted fields.', { distributor_id: 'Choose an active distributor.' });
  const ref = reference('DEL');
  try {
    await tx(async (conn) => {
      const o = await one('SELECT id, reference, status, delivery_address FROM orders WHERE id = ? FOR UPDATE', [d.order_id], conn);
      if (!o) throw new HttpError(404, 'Order not found.');
      if (o.status !== 'Ready for Distribution') throw new HttpError(409, 'Only orders that are “Ready for Distribution” can be assigned.');
      if (await one('SELECT id FROM distributions WHERE order_id = ?', [o.id], conn)) throw new HttpError(409, 'This order is already assigned to a distributor.');
      const r = await run('INSERT INTO distributions (reference,order_id,distributor_id,destination,status) VALUES (?,?,?,?,?)', [ref, o.id, dist.id, o.delivery_address, 'Assigned'], conn);
      await track(conn, r.insertId, 'Assigned', `Assigned to ${dist.name}`, req.user.id);
      await orders.addHistory(conn, o.id, 'Ready for Distribution', `Assigned to distributor ${dist.name}`, req.user.id);
    });
  } catch (e) { if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'This order was just assigned to another distributor.'); throw e; }
  await logActivity(req, 'Distribution assigned', `${ref} → ${dist.name}`);
  res.status(201).json({ message: `Delivery ${ref} assigned to ${dist.name}.` });
});

exports.reassign = asyncHandler(async (req, res) => {
  const d = validate(req.body, { distributor_id: { type: 'int', min: 1, label: 'Distributor' } });
  const cur = await getOne(req.user, Number(req.params.id) || 0);
  if (!cur) throw new HttpError(404, 'Delivery not found.');
  if (cur.status !== 'Assigned') throw new HttpError(409, 'Only deliveries that have not started can be reassigned.');
  const dist = await one(`SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND r.name = 'Distributor' AND u.status = 'Active'`, [d.distributor_id]);
  if (!dist) throw new HttpError(422, 'Please correct the highlighted fields.', { distributor_id: 'Choose an active distributor.' });
  await tx(async (conn) => {
    await run('UPDATE distributions SET distributor_id = ? WHERE id = ?', [dist.id, cur.id], conn);
    await track(conn, cur.id, 'Assigned', `Reassigned to ${dist.name}`, req.user.id);
  });
  await logActivity(req, 'Distribution reassigned', `${cur.reference} → ${dist.name}`);
  res.json({ message: 'Distributor updated.' });
});

exports.setStatus = asyncHandler(async (req, res) => {
  const d = validate(req.body, { status: { type: 'enum', values: STATUSES, label: 'Status' }, note: { max: 255, required: false, nullable: true } });
  const cur = await getOne(req.user, Number(req.params.id) || 0);
  if (!cur || req.user.role === ROLES.SUPPLIER) throw new HttpError(cur ? 403 : 404, cur ? 'You do not have permission to perform this action.' : 'Delivery not found.');
  if (!(DFLOW[cur.status] || []).includes(d.status)) throw new HttpError(409, `A delivery that is “${cur.status}” cannot be changed to “${d.status}”.`);
  await tx(async (conn) => {
    await run("UPDATE distributions SET status = ?, delivered_at = IF(? = 'Delivered', NOW(), NULL) WHERE id = ?", [d.status, d.status, cur.id], conn);
    await track(conn, cur.id, d.status, d.note, req.user.id);
    const o = { userId: req.user.id, internal: true };
    if (d.status === 'In Transit') await orders.transition(conn, cur.order_id, 'In Transit', { ...o, note: d.note || 'Out for delivery' });
    else if (d.status === 'Delivered') await orders.transition(conn, cur.order_id, 'Delivered', { ...o, note: d.note || 'Delivered to buyer' });
    else if (d.status === 'Returned') await orders.transition(conn, cur.order_id, 'Cancelled', { ...o, note: d.note || 'Delivery returned; stock restored' });
    else if (d.status === 'Failed') await orders.addHistory(conn, cur.order_id, 'In Transit', d.note || 'Delivery attempt failed', req.user.id);
  });
  await logActivity(req, 'Delivery status changed', `${cur.reference}: ${cur.status} → ${d.status}`);
  res.json({ data: await getOne(req.user, cur.id) });
});
