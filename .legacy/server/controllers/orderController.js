const { rows, one, run, tx } = require('../config/db');
const orders = require('../models/orderModel');
const { validate, pageParams, pageResult } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');
const { reference } = require('../utils/reference');
const { ROLES } = require('../middleware/auth');

function parseItems(body) {
  if (!Array.isArray(body.items) || body.items.length < 1) throw new HttpError(422, 'Add at least one product to the order.');
  if (body.items.length > 50) throw new HttpError(422, 'An order can contain at most 50 products.');
  const merged = new Map();
  for (const raw of body.items) {
    const it = validate(raw, { product_id: { type: 'int', min: 1, label: 'Product' }, quantity: { type: 'number', min: 0.01, max: 999999, label: 'Quantity' } });
    merged.set(it.product_id, Math.round(((merged.get(it.product_id) || 0) + it.quantity) * 100) / 100);
  }
  return [...merged].map(([product_id, quantity]) => ({ product_id, quantity }));
}

// Loads products, checks availability + stock, and returns priced lines. Does not change stock.
async function priceLines(items, conn) {
  const out = [];
  for (const it of items) {
    const p = await one(`SELECT p.id, p.name, p.unit, p.price, p.is_available, p.supplier_id, i.quantity AS stock, u.status AS supplier_status
        FROM products p JOIN inventory i ON i.product_id = p.id JOIN users u ON u.id = p.supplier_id WHERE p.id = ?`, [it.product_id], conn);
    if (!p || !p.is_available || p.supplier_status !== 'Active') throw new HttpError(409, `“${p ? p.name : 'A product'}” is no longer available.`);
    if (it.quantity > p.stock) throw new HttpError(409, `Only ${p.stock} ${p.unit} of “${p.name}” is in stock.`);
    out.push({ ...it, name: p.name, unit: p.unit, unit_price: p.price, supplier_id: p.supplier_id, subtotal: Math.round(p.price * it.quantity * 100) / 100 });
  }
  return out;
}

async function insertItems(conn, orderId, lines) {
  for (const l of lines) await run('INSERT INTO order_items (order_id,product_id,product_name,unit,unit_price,quantity,subtotal) VALUES (?,?,?,?,?,?,?)',
    [orderId, l.product_id, l.name, l.unit, l.unit_price, l.quantity, l.subtotal], conn);
}

exports.list = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query);
  const r = await orders.list(req.user, req.query, pg);
  res.json(pageResult(r.data, r.total, pg, { summary: r.summary }));
});

exports.get = asyncHandler(async (req, res) => {
  const o = await orders.detail(req.user, Number(req.params.id) || 0);
  if (!o) throw new HttpError(404, 'Order not found.');
  res.json({ data: o });
});

exports.create = asyncHandler(async (req, res) => {
  const d = validate(req.body, { delivery_address: { label: 'Delivery address', min: 5, max: 255 }, notes: { max: 500, required: false, nullable: true } });
  const items = parseItems(req.body);
  const created = await tx(async (conn) => {
    const lines = await priceLines(items, conn);
    const bySupplier = new Map();
    lines.forEach((l) => bySupplier.set(l.supplier_id, [...(bySupplier.get(l.supplier_id) || []), l]));
    const made = [];
    for (const [supplierId, group] of bySupplier) {
      const total = Math.round(group.reduce((s, l) => s + l.subtotal, 0) * 100) / 100;
      const ref = reference('ORD');
      const r = await run('INSERT INTO orders (reference,buyer_id,supplier_id,status,total_amount,delivery_address,notes) VALUES (?,?,?,?,?,?,?)',
        [ref, req.user.id, supplierId, 'Pending', total, d.delivery_address, d.notes ?? null], conn);
      await insertItems(conn, r.insertId, group);
      await orders.addHistory(conn, r.insertId, 'Pending', 'Order placed', req.user.id);
      made.push({ id: r.insertId, reference: ref, total_amount: total });
    }
    return made;
  });
  await logActivity(req, 'Order placed', created.map((c) => c.reference).join(', '));
  res.status(201).json({ data: created, message: created.length > 1 ? `Your cart was split into ${created.length} orders (one per supplier).` : 'Order placed.' });
});

// Edit address/notes and, optionally, items while an order is still Pending.
exports.update = asyncHandler(async (req, res) => {
  const o = await orders.detail(req.user, Number(req.params.id) || 0);
  if (!o) throw new HttpError(404, 'Order not found.');
  if (req.user.role === ROLES.BUYER && o.buyer_id !== req.user.id) throw new HttpError(404, 'Order not found.');
  if (o.status !== 'Pending') throw new HttpError(409, 'Only pending orders can be edited.');
  const d = validate(req.body, { delivery_address: { label: 'Delivery address', min: 5, max: 255 }, notes: { max: 500, required: false, nullable: true } });
  await tx(async (conn) => {
    await run('UPDATE orders SET delivery_address = ?, notes = ? WHERE id = ?', [d.delivery_address, d.notes ?? null, o.id], conn);
    if (req.body.items !== undefined) {
      const lines = await priceLines(parseItems(req.body), conn);
      if (lines.some((l) => l.supplier_id !== o.supplier_id)) throw new HttpError(422, 'All items must come from the same supplier as this order.');
      await run('DELETE FROM order_items WHERE order_id = ?', [o.id], conn);
      await insertItems(conn, o.id, lines);
      await run('UPDATE orders SET total_amount = ? WHERE id = ?', [Math.round(lines.reduce((s, l) => s + l.subtotal, 0) * 100) / 100, o.id], conn);
      await orders.addHistory(conn, o.id, 'Pending', 'Order edited', req.user.id);
    }
  });
  await logActivity(req, 'Order edited', o.reference);
  res.json({ data: await orders.detail(req.user, o.id) });
});

exports.setStatus = asyncHandler(async (req, res) => {
  const d = validate(req.body, { status: { type: 'enum', values: orders.STATUSES, label: 'Status' }, note: { max: 255, required: false, nullable: true } });
  const o = await orders.detail(req.user, Number(req.params.id) || 0);
  if (!o) throw new HttpError(404, 'Order not found.');
  const role = req.user.role;
  const allowed =
    role === ROLES.ADMIN ||
    (role === ROLES.SUPPLIER && o.supplier_id === req.user.id) ||
    (role === ROLES.BUYER && o.buyer_id === req.user.id && o.status === 'Pending' && d.status === 'Cancelled');
  if (!allowed) throw new HttpError(403, 'You do not have permission to perform this action.');
  if (['In Transit', 'Delivered'].includes(d.status)) throw new HttpError(409, 'In Transit and Delivered are set from the Distribution module.');
  if (d.status === 'Cancelled' && o.distribution_id) throw new HttpError(409, 'This order is already assigned to a distributor. Cancel the delivery from the Distribution module.');
  await tx((conn) => orders.transition(conn, o.id, d.status, { userId: req.user.id, note: d.note }));
  await logActivity(req, 'Order status changed', `${o.reference}: ${o.status} → ${d.status}`);
  res.json({ data: await orders.detail(req.user, o.id) });
});
