const { rows, one, run, tx } = require('../config/db');
const inventory = require('../models/inventoryModel');
const { validate, pageParams, pageResult, like } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');
const { ROLES } = require('../middleware/auth');

const scope = (req) => (req.user.role === ROLES.SUPPLIER ? req.user.id : null);
const INV = `FROM inventory i JOIN products p ON p.id = i.product_id JOIN users u ON u.id = p.supplier_id JOIN categories c ON c.id = p.category_id`;

exports.list = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query);
  const w = [], p = [];
  const sid = scope(req) || Number(req.query.supplier) || null;
  if (sid) { w.push('p.supplier_id = ?'); p.push(sid); }
  if (req.query.q) { w.push('(p.name LIKE ? OR c.name LIKE ?)'); p.push(like(req.query.q), like(req.query.q)); }
  if (['In Stock', 'Low Stock', 'Out of Stock'].includes(req.query.status)) { w.push(`${inventory.STATUS_SQL} = ?`); p.push(req.query.status); }
  const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const total = (await one(`SELECT COUNT(*) c ${INV} ${where}`, p)).c;
  const data = await rows(`SELECT p.id, p.name, p.unit, p.image_path, c.name AS category, u.name AS supplier, i.quantity, i.low_stock_threshold AS threshold,
      ${inventory.STATUS_SQL} AS status, i.updated_at ${INV} ${where} ORDER BY p.name LIMIT ${pg.limit} OFFSET ${pg.offset}`, p);
  res.json(pageResult(data, total, pg, { summary: await inventory.summary(scope(req)) }));
});

exports.adjust = asyncHandler(async (req, res) => {
  const d = validate(req.body, {
    type: { type: 'enum', values: ['stock_in', 'stock_out', 'set'], label: 'Adjustment type' },
    quantity: { type: 'number', label: 'Quantity', min: 0, max: 9999999 },
    note: { max: 255, required: false, nullable: true },
    low_stock_threshold: { type: 'number', min: 0, max: 9999999, required: false }
  });
  const prod = await one('SELECT id, name, supplier_id FROM products WHERE id = ?', [req.params.id]);
  if (!prod || (scope(req) && prod.supplier_id !== scope(req))) throw new HttpError(404, 'Product not found.');
  if (d.type !== 'set' && d.quantity <= 0) throw new HttpError(422, 'Please correct the highlighted fields.', { quantity: 'Quantity must be greater than 0.' });
  const after = await tx(async (conn) => {
    const cur = await one('SELECT quantity FROM inventory WHERE product_id = ? FOR UPDATE', [prod.id], conn);
    const delta = d.type === 'stock_in' ? d.quantity : d.type === 'stock_out' ? -d.quantity : d.quantity - cur.quantity;
    const result = delta === 0 ? cur.quantity : await inventory.applyChange(conn, prod.id, delta, d.type === 'set' ? 'adjustment' : d.type, { note: d.note || null, userId: req.user.id });
    if (d.low_stock_threshold !== undefined) await run('UPDATE inventory SET low_stock_threshold = ? WHERE product_id = ?', [d.low_stock_threshold, prod.id], conn);
    return result;
  });
  await logActivity(req, 'Inventory updated', `${prod.name}: ${d.type} ${d.quantity} → ${after}`);
  res.json({ data: { product_id: prod.id, quantity: after } });
});

exports.transactions = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query);
  const w = [], p = [];
  if (scope(req)) { w.push('p.supplier_id = ?'); p.push(scope(req)); }
  if (req.query.product) { w.push('t.product_id = ?'); p.push(Number(req.query.product) || 0); }
  if (['initial', 'stock_in', 'stock_out', 'adjustment', 'order_deduct', 'order_restore'].includes(req.query.type)) { w.push('t.type = ?'); p.push(req.query.type); }
  if (req.query.q) { w.push('(p.name LIKE ? OR t.reference LIKE ?)'); p.push(like(req.query.q), like(req.query.q)); }
  const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const from = `FROM inventory_transactions t JOIN products p ON p.id = t.product_id LEFT JOIN users u ON u.id = t.user_id`;
  const total = (await one(`SELECT COUNT(*) c ${from} ${where}`, p)).c;
  const data = await rows(`SELECT t.id, t.product_id, p.name AS product, p.unit, t.type, t.quantity_change, t.quantity_after, t.reference, t.note, u.name AS user, t.created_at
    ${from} ${where} ORDER BY t.created_at DESC, t.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`, p);
  res.json(pageResult(data, total, pg));
});
