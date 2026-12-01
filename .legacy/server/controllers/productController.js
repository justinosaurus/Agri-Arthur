const { one, run, tx } = require('../config/db');
const products = require('../models/productModel');
const inventory = require('../models/inventoryModel');
const { removeImage } = require('../middleware/upload');
const { validate, pageParams, pageResult } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');
const { ROLES } = require('../middleware/auth');

const UNITS = ['kg', 'g', 'sack', 'bundle', 'piece', 'tray', 'dozen', 'crate', 'liter', 'pack'];
const isSupplier = (req) => req.user.role === ROLES.SUPPLIER;

const baseSchema = {
  name: { label: 'Product name', min: 2, max: 120 },
  category_id: { type: 'int', label: 'Category', min: 1 },
  description: { max: 2000, required: false, nullable: true },
  price: { type: 'number', label: 'Price', min: 0, max: 9999999 },
  unit: { type: 'enum', values: UNITS, label: 'Unit' },
  is_available: { type: 'bool', required: false, default: true },
  low_stock_threshold: { type: 'number', label: 'Low-stock threshold', min: 0, max: 9999999, required: false, default: 10 }
};

exports.UNITS = UNITS;
exports.units = (req, res) => res.json({ data: UNITS });

exports.list = asyncHandler(async (req, res) => {
  const pg = pageParams(req.query);
  const supplierId = isSupplier(req) ? req.user.id : (Number(req.query.supplier) || null);
  const r = await products.list({ q: req.query.q, category: req.query.category, status: req.query.status, supplierId }, pg);
  res.json(pageResult(r.data, r.total, pg, { summary: await products.summary(isSupplier(req) ? req.user.id : null) }));
});

exports.get = asyncHandler(async (req, res) => {
  const p = await products.byId(req.params.id);
  if (!p || (isSupplier(req) && p.supplier_id !== req.user.id)) throw new HttpError(404, 'Product not found.');
  res.json({ data: p });
});

exports.create = asyncHandler(async (req, res) => {
  try {
    const schema = { ...baseSchema, initial_stock: { type: 'number', label: 'Initial stock', min: 0, max: 9999999, required: false, default: 0 } };
    if (!isSupplier(req)) schema.supplier_id = { type: 'int', label: 'Supplier', min: 1 };
    const d = validate(req.body, schema);
    const supplierId = isSupplier(req) ? req.user.id : d.supplier_id;
    const sup = await one(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=? AND r.name='Farmer/Supplier' AND u.status='Active'`, [supplierId]);
    if (!sup) throw new HttpError(422, 'Please correct the highlighted fields.', { supplier_id: 'Choose an active supplier.' });
    if (!(await one('SELECT id FROM categories WHERE id = ?', [d.category_id]))) throw new HttpError(422, 'Please correct the highlighted fields.', { category_id: 'Choose a valid category.' });
    const id = await tx(async (conn) => {
      const r = await run('INSERT INTO products (supplier_id,category_id,name,description,price,unit,image_path,is_available) VALUES (?,?,?,?,?,?,?,?)',
        [supplierId, d.category_id, d.name, d.description ?? null, d.price, d.unit, req.newImage, d.is_available ? 1 : 0], conn);
      await run('INSERT INTO inventory (product_id, quantity, low_stock_threshold) VALUES (?,0,?)', [r.insertId, d.low_stock_threshold], conn);
      if (d.initial_stock > 0) await inventory.applyChange(conn, r.insertId, d.initial_stock, 'initial', { note: 'Initial stock', userId: req.user.id });
      return r.insertId;
    });
    await logActivity(req, 'Product created', `${d.name} (${d.initial_stock} ${d.unit})`);
    res.status(201).json({ data: await products.byId(id) });
  } catch (e) { removeImage(req.newImage); throw e; }
});

exports.update = asyncHandler(async (req, res) => {
  try {
    const cur = await products.byId(req.params.id);
    if (!cur || (isSupplier(req) && cur.supplier_id !== req.user.id)) throw new HttpError(404, 'Product not found.');
    const d = validate(req.body, baseSchema);
    if (!(await one('SELECT id FROM categories WHERE id = ?', [d.category_id]))) throw new HttpError(422, 'Please correct the highlighted fields.', { category_id: 'Choose a valid category.' });
    const removing = String(req.body.remove_image) === 'true';
    const image = req.newImage || (removing ? null : cur.image_path);
    await tx(async (conn) => {
      await run('UPDATE products SET category_id=?, name=?, description=?, price=?, unit=?, image_path=?, is_available=? WHERE id=?',
        [d.category_id, d.name, d.description ?? null, d.price, d.unit, image, d.is_available ? 1 : 0, cur.id], conn);
      await run('UPDATE inventory SET low_stock_threshold=? WHERE product_id=?', [d.low_stock_threshold, cur.id], conn);
    });
    if (cur.image_path && cur.image_path !== image) removeImage(cur.image_path);
    await logActivity(req, 'Product updated', d.name);
    res.json({ data: await products.byId(cur.id) });
  } catch (e) { removeImage(req.newImage); throw e; }
});

exports.remove = asyncHandler(async (req, res) => {
  const cur = await products.byId(req.params.id);
  if (!cur || (isSupplier(req) && cur.supplier_id !== req.user.id)) throw new HttpError(404, 'Product not found.');
  const used = await one('SELECT COUNT(*) c FROM order_items WHERE product_id = ?', [cur.id]);
  if (used.c > 0) throw new HttpError(409, 'This product appears in existing orders, so it cannot be deleted. Mark it as unavailable instead.');
  await run('DELETE FROM products WHERE id = ?', [cur.id]);
  removeImage(cur.image_path);
  await logActivity(req, 'Product deleted', cur.name);
  res.json({ message: 'Product deleted.' });
});
