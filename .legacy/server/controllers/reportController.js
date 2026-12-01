const { rows, one } = require('../config/db');
const inventory = require('../models/inventoryModel');
const { asyncHandler, HttpError } = require('../utils/httpError');
const { pageParams, pageResult, like } = require('../utils/validate');
const { ROLES } = require('../middleware/auth');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function range(q, col) {
  const w = [], p = [];
  if (DATE_RE.test(q.from || '')) { w.push(`DATE(${col}) >= ?`); p.push(q.from); }
  if (DATE_RE.test(q.to || '')) { w.push(`DATE(${col}) <= ?`); p.push(q.to); }
  return { w, p };
}
function orderScope(user) {
  if (user.role === ROLES.SUPPLIER) return { sql: 'o.supplier_id = ?', p: [user.id] };
  if (user.role === ROLES.DISTRIBUTOR) return { sql: 'o.id IN (SELECT order_id FROM distributions WHERE distributor_id = ?)', p: [user.id] };
  return { sql: '1=1', p: [] };
}
const countMap = (list, key = 'status') => Object.fromEntries(list.map((r) => [r[key], Number(r.c)]));

exports.summary = asyncHandler(async (req, res) => {
  const u = req.user, sc = orderScope(u), rg = range(req.query, 'o.created_at');
  const ow = ['1=1'].concat(sc.sql === '1=1' ? [] : [sc.sql], rg.w).join(' AND '), op = [...sc.p, ...rg.p];
  const supplierId = u.role === ROLES.SUPPLIER ? u.id : null;

  const ordersByStatus = countMap(await rows(`SELECT o.status, COUNT(*) c FROM orders o WHERE ${ow} GROUP BY o.status`, op));
  const money = await one(`SELECT COALESCE(SUM(CASE WHEN o.status='Delivered' THEN o.total_amount END),0) sales,
      COALESCE(SUM(CASE WHEN o.status<>'Cancelled' THEN o.total_amount END),0) ordered FROM orders o WHERE ${ow}`, op);

  const dg = ['1=1'].concat(u.role === ROLES.DISTRIBUTOR ? ['d.distributor_id = ?'] : [], u.role === ROLES.SUPPLIER ? ['o.supplier_id = ?'] : [], range(req.query, 'd.assigned_at').w).join(' AND ');
  const dp = [...(u.role === ROLES.DISTRIBUTOR || u.role === ROLES.SUPPLIER ? [u.id] : []), ...range(req.query, 'd.assigned_at').p];
  const distByStatus = countMap(await rows(`SELECT d.status, COUNT(*) c FROM distributions d JOIN orders o ON o.id = d.order_id WHERE ${dg} GROUP BY d.status`, dp));

  const totals = {
    orders: Object.values(ordersByStatus).reduce((a, b) => a + b, 0),
    sales_total: money.sales, ordered_value: money.ordered,
    pending_distributions: (distByStatus['Assigned'] || 0) + (distByStatus['In Transit'] || 0) + (distByStatus['Failed'] || 0),
    completed_deliveries: distByStatus['Delivered'] || 0
  };
  let stock = null;
  if (u.role !== ROLES.DISTRIBUTOR) {
    const pw = supplierId ? 'WHERE p.supplier_id = ?' : '';
    const pp = supplierId ? [supplierId] : [];
    const pr = await one(`SELECT COUNT(*) products, COALESCE(SUM(i.quantity),0) units FROM products p JOIN inventory i ON i.product_id = p.id ${pw}`, pp);
    stock = await inventory.summary(supplierId);
    totals.products = pr.products; totals.inventory_units = pr.units;
    totals.low_stock = stock['Low Stock']; totals.out_of_stock = stock['Out of Stock'];
    if (u.role === ROLES.ADMIN) totals.users = (await one('SELECT COUNT(*) c FROM users')).c;
  }

  // Monthly series: the chosen range, or the last 6 months.
  const mr = range(req.query, 'o.created_at');
  const mw = ['o.status <> \'Cancelled\''].concat(sc.sql === '1=1' ? [] : [sc.sql], mr.w.length ? mr.w : ['o.created_at >= DATE_SUB(DATE_FORMAT(NOW(), \'%Y-%m-01\'), INTERVAL 5 MONTH)']).join(' AND ');
  const monthly = await rows(`SELECT DATE_FORMAT(o.created_at, '%Y-%m') AS month, COUNT(*) AS orders, COALESCE(SUM(o.total_amount),0) AS amount FROM orders o WHERE ${mw} GROUP BY month ORDER BY month`, [...sc.p, ...mr.p]);

  const top = await rows(`SELECT i.product_name AS name, i.unit, SUM(i.quantity) AS qty, SUM(i.subtotal) AS amount FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status <> 'Cancelled' AND ${ow} GROUP BY i.product_id, i.product_name, i.unit ORDER BY amount DESC LIMIT 6`, op);
  const byCat = await rows(`SELECT c.name AS category, SUM(i.subtotal) AS amount FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id
      WHERE o.status <> 'Cancelled' AND ${ow} GROUP BY c.id, c.name ORDER BY amount DESC`, op);
  res.json({ data: { totals, orders_by_status: ordersByStatus, distributions_by_status: distByStatus, stock_status: stock, monthly, top_products: top, sales_by_category: byCat } });
});

exports.dashboardExtras = asyncHandler(async (req, res) => {
  const u = req.user, out = {};
  if (u.role === ROLES.ADMIN || u.role === ROLES.SUPPLIER) {
    const w = u.role === ROLES.SUPPLIER ? 'AND p.supplier_id = ?' : '', p = u.role === ROLES.SUPPLIER ? [u.id] : [];
    out.low_stock = await rows(`SELECT p.id, p.name, p.unit, i.quantity, i.low_stock_threshold AS threshold, ${inventory.STATUS_SQL} AS status
      FROM inventory i JOIN products p ON p.id = i.product_id WHERE p.is_available = 1 AND i.quantity <= i.low_stock_threshold ${w} ORDER BY i.quantity LIMIT 6`, p);
  }
  if (u.role === ROLES.ADMIN) out.activity = await rows(`SELECT l.action, l.details, l.created_at, u.name AS user FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 8`);
  res.json({ data: out });
});

exports.activity = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query, 15);
  const w = [], p = [];
  if (req.query.q) { w.push('(l.action LIKE ? OR l.details LIKE ? OR u.name LIKE ?)'); p.push(like(req.query.q), like(req.query.q), like(req.query.q)); }
  const rg = range(req.query, 'l.created_at'); w.push(...rg.w); p.push(...rg.p);
  const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const total = (await one(`SELECT COUNT(*) c FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ${where}`, p)).c;
  const data = await rows(`SELECT l.id, l.action, l.details, l.ip_address, l.created_at, u.name AS user FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id ${where} ORDER BY l.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`, p);
  res.json(pageResult(data, total, pg));
});

// ---- CSV export ----
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralize spreadsheet formula injection
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
exports.exportCsv = asyncHandler(async (req, res) => {
  const u = req.user, type = req.query.type, sc = orderScope(u);
  let head, data;
  if (type === 'orders') {
    const rg = range(req.query, 'o.created_at');
    const w = [sc.sql, ...rg.w].join(' AND ');
    head = ['Reference', 'Date', 'Buyer', 'Supplier', 'Items', 'Total (PHP)', 'Status'];
    data = (await rows(`SELECT o.reference, o.created_at, b.name buyer, s.name supplier, (SELECT GROUP_CONCAT(CONCAT(i.product_name,' x',i.quantity,' ',i.unit) SEPARATOR '; ') FROM order_items i WHERE i.order_id=o.id) items, o.total_amount, o.status
      FROM orders o JOIN users b ON b.id=o.buyer_id JOIN users s ON s.id=o.supplier_id WHERE ${w} ORDER BY o.created_at DESC`, [...sc.p, ...rg.p])).map((r) => Object.values(r));
  } else if (type === 'inventory' && u.role !== ROLES.DISTRIBUTOR) {
    head = ['Product', 'Category', 'Supplier', 'Quantity', 'Unit', 'Low-stock threshold', 'Status'];
    data = (await rows(`SELECT p.name, c.name cat, s.name supplier, i.quantity, p.unit, i.low_stock_threshold, ${inventory.STATUS_SQL} st FROM inventory i JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id JOIN users s ON s.id=p.supplier_id
      ${u.role === ROLES.SUPPLIER ? 'WHERE p.supplier_id = ?' : ''} ORDER BY p.name`, u.role === ROLES.SUPPLIER ? [u.id] : [])).map((r) => Object.values(r));
  } else if (type === 'distributions') {
    const rg = range(req.query, 'd.assigned_at');
    const w = ['1=1', ...(u.role === ROLES.DISTRIBUTOR ? ['d.distributor_id = ?'] : []), ...(u.role === ROLES.SUPPLIER ? ['o.supplier_id = ?'] : []), ...rg.w].join(' AND ');
    head = ['Delivery', 'Order', 'Buyer', 'Destination', 'Distributor', 'Assigned', 'Delivered', 'Status'];
    data = (await rows(`SELECT d.reference, o.reference oref, b.name buyer, d.destination, x.name distributor, d.assigned_at, d.delivered_at, d.status FROM distributions d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id JOIN users x ON x.id=d.distributor_id
      WHERE ${w} ORDER BY d.assigned_at DESC`, [...(u.role === ROLES.DISTRIBUTOR || u.role === ROLES.SUPPLIER ? [u.id] : []), ...rg.p])).map((r) => Object.values(r));
  } else throw new HttpError(422, 'Unknown report type.');
  const csv = '\uFEFF' + [head, ...data].map((r) => r.map(csvCell).join(',')).join('\r\n');
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="agridistribute-${type}-${new Date().toISOString().slice(0, 10)}.csv"` });
  res.send(csv);
});

exports.notifications = asyncHandler(async (req, res) => {
  const u = req.user, n = [];
  if (u.role === ROLES.ADMIN || u.role === ROLES.SUPPLIER) {
    const sid = u.role === ROLES.SUPPLIER ? u.id : null;
    const low = await rows(`SELECT p.name, p.unit, i.quantity, ${inventory.STATUS_SQL} st FROM inventory i JOIN products p ON p.id=i.product_id WHERE p.is_available=1 AND i.quantity <= i.low_stock_threshold ${sid ? 'AND p.supplier_id=?' : ''} ORDER BY i.quantity LIMIT 5`, sid ? [sid] : []);
    low.forEach((r) => n.push({ title: r.st === 'Out of Stock' ? 'Out of stock' : 'Low stock alert', text: `${r.name}: ${r.quantity} ${r.unit} left`, link: 'page.html?p=inventory' }));
    const pend = (await one(`SELECT COUNT(*) c FROM orders o WHERE o.status='Pending' ${sid ? 'AND o.supplier_id=?' : ''}`, sid ? [sid] : [])).c;
    if (pend) n.push({ title: 'Orders awaiting confirmation', text: `${pend} pending order(s)`, link: 'page.html?p=orders' });
  }
  if (u.role === ROLES.DISTRIBUTOR) {
    const ready = (await one(`SELECT COUNT(*) c FROM orders o LEFT JOIN distributions d ON d.order_id=o.id WHERE o.status='Ready for Distribution' AND d.id IS NULL`)).c;
    if (ready) n.push({ title: 'Orders ready for distribution', text: `${ready} order(s) waiting for a distributor`, link: 'page.html?p=orders' });
    const mine = (await one(`SELECT COUNT(*) c FROM distributions WHERE distributor_id=? AND status IN ('Assigned','In Transit')`, [u.id])).c;
    if (mine) n.push({ title: 'Active deliveries', text: `${mine} delivery(ies) assigned to you`, link: 'page.html?p=deliveries' });
  }
  if (u.role === ROLES.BUYER) {
    const h = await rows(`SELECT o.reference, h.status, h.created_at FROM order_status_history h JOIN orders o ON o.id=h.order_id WHERE o.buyer_id=? AND h.created_at >= DATE_SUB(NOW(), INTERVAL 14 DAY) AND h.status <> 'Pending' ORDER BY h.id DESC LIMIT 6`, [u.id]);
    h.forEach((r) => n.push({ title: `Order ${r.status}`, text: r.reference, link: 'marketplace.html#orders', time: r.created_at }));
  }
  res.json({ data: n });
});
