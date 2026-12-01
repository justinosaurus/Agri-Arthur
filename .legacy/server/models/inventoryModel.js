const { rows, one, run } = require('../config/db');
const { HttpError } = require('../utils/httpError');

/**
 * Atomically change stock inside a transaction. Locks the inventory row, refuses to go negative,
 * and writes an inventory_transactions history record. `delta` is positive (add) or negative (deduct).
 */
async function applyChange(conn, productId, delta, type, { reference = null, note = null, userId = null } = {}) {
  const inv = await one('SELECT i.quantity, p.name FROM inventory i JOIN products p ON p.id = i.product_id WHERE i.product_id = ? FOR UPDATE', [productId], conn);
  if (!inv) throw new HttpError(404, 'Inventory record not found.');
  const after = Math.round((inv.quantity + delta) * 100) / 100;
  if (after < 0) throw new HttpError(409, `Insufficient stock for “${inv.name}”: only ${inv.quantity} available.`);
  await run('UPDATE inventory SET quantity = ? WHERE product_id = ?', [after, productId], conn);
  await run('INSERT INTO inventory_transactions (product_id,type,quantity_change,quantity_after,reference,note,user_id) VALUES (?,?,?,?,?,?,?)',
    [productId, type, delta, after, reference, note, userId], conn);
  return after;
}

const STATUS_SQL = `CASE WHEN i.quantity <= 0 THEN 'Out of Stock' WHEN i.quantity <= i.low_stock_threshold THEN 'Low Stock' ELSE 'In Stock' END`;

async function summary(supplierId) {
  const w = supplierId ? 'WHERE p.supplier_id = ?' : '';
  const r = await rows(`SELECT ${STATUS_SQL} AS status, COUNT(*) c FROM inventory i JOIN products p ON p.id = i.product_id ${w} GROUP BY status`, supplierId ? [supplierId] : []);
  const s = { 'In Stock': 0, 'Low Stock': 0, 'Out of Stock': 0 };
  r.forEach((x) => { s[x.status] = x.c; });
  return s;
}
module.exports = { applyChange, STATUS_SQL, summary };
