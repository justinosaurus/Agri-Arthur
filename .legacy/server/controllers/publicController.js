const { rows, one } = require('../config/db');
const products = require('../models/productModel');
const { pageParams, pageResult } = require('../utils/validate');
const { asyncHandler } = require('../utils/httpError');

exports.products = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query, 12);
  const r = await products.list({ q: req.query.q, category: req.query.category, publicOnly: true }, pg);
  const data = r.data.map((p) => ({ id: p.id, name: p.name, description: p.description, price: p.price, unit: p.unit, image_path: p.image_path,
    category: p.category, supplier: p.supplier, stock: p.stock, status: p.status }));
  res.json(pageResult(data, r.total, pg));
});
exports.categories = asyncHandler(async (req, res) => {
  res.json({ data: await rows('SELECT id, name FROM categories ORDER BY name') });
});
exports.stats = asyncHandler(async (req, res) => {
  const r = await one(`SELECT
    (SELECT COUNT(*) FROM products WHERE is_available = 1) AS products,
    (SELECT COUNT(*) FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='Farmer/Supplier' AND u.status='Active') AS suppliers,
    (SELECT COUNT(*) FROM orders WHERE status='Delivered') AS deliveries`);
  res.json({ data: r });
});
