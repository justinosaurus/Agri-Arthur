const { rows, one } = require('../config/db');
const { like } = require('../utils/validate');
const { STATUS_SQL } = require('./inventoryModel');

const BASE = `SELECT p.id, p.name, p.description, p.price, p.unit, p.image_path, p.is_available, p.created_at,
       p.supplier_id, u.name AS supplier, c.id AS category_id, c.name AS category,
       i.quantity AS stock, i.low_stock_threshold AS threshold,
       CASE WHEN p.is_available = 0 THEN 'Unavailable' ELSE ${STATUS_SQL} END AS status
  FROM products p JOIN users u ON u.id = p.supplier_id JOIN categories c ON c.id = p.category_id JOIN inventory i ON i.product_id = p.id`;

const byId = (id, conn) => one(`${BASE} WHERE p.id = ?`, [id], conn);

function filters({ q, category, status, supplierId, publicOnly }) {
  const w = [], p = [];
  if (supplierId) { w.push('p.supplier_id = ?'); p.push(supplierId); }
  if (publicOnly) w.push('p.is_available = 1 AND u.status = \'Active\'');
  if (q) { w.push('(p.name LIKE ? OR c.name LIKE ? OR u.name LIKE ?)'); p.push(like(q), like(q), like(q)); }
  if (category) { w.push('p.category_id = ?'); p.push(Number(category) || 0); }
  if (status === 'Unavailable') w.push('p.is_available = 0');
  else if (['In Stock', 'Low Stock', 'Out of Stock'].includes(status)) { w.push(`p.is_available = 1 AND ${STATUS_SQL} = ?`); p.push(status); }
  return { where: w.length ? 'WHERE ' + w.join(' AND ') : '', params: p };
}
async function list(f, { limit, offset }) {
  const { where, params } = filters(f);
  const total = (await one(`SELECT COUNT(*) c FROM products p JOIN users u ON u.id=p.supplier_id JOIN categories c ON c.id=p.category_id JOIN inventory i ON i.product_id=p.id ${where}`, params)).c;
  const data = await rows(`${BASE} ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  return { data, total };
}
async function summary(supplierId) {
  const w = supplierId ? 'WHERE p.supplier_id = ?' : '';
  const r = await one(`SELECT COUNT(*) total, COALESCE(SUM(p.is_available=1),0) available, COALESCE(SUM(p.is_available=0),0) unavailable,
      COALESCE(SUM(p.is_available=1 AND i.quantity>0 AND i.quantity<=i.low_stock_threshold),0) low
      FROM products p JOIN inventory i ON i.product_id=p.id ${w}`, supplierId ? [supplierId] : []);
  return { total: Number(r.total), available: Number(r.available), unavailable: Number(r.unavailable), low: Number(r.low) };
}
module.exports = { byId, list, summary, BASE };
