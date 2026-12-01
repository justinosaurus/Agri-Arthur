const { rows, one, run } = require('../config/db');
const { validate } = require('../utils/validate');
const { HttpError, asyncHandler } = require('../utils/httpError');
const { logActivity } = require('../utils/activity');

const schema = { name: { label: 'Category name', min: 2, max: 80 }, description: { max: 255, required: false, nullable: true } };
exports.list = asyncHandler(async (req, res) => {
  res.json({ data: await rows(`SELECT c.id, c.name, c.description, COUNT(p.id) AS products FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY c.name`) });
});
exports.create = asyncHandler(async (req, res) => {
  const d = validate(req.body, schema);
  if (await one('SELECT id FROM categories WHERE name = ?', [d.name])) throw new HttpError(422, 'Please correct the highlighted fields.', { name: 'That category already exists.' });
  const r = await run('INSERT INTO categories (name, description) VALUES (?,?)', [d.name, d.description ?? null]);
  await logActivity(req, 'Category created', d.name);
  res.status(201).json({ data: { id: r.insertId, ...d } });
});
exports.update = asyncHandler(async (req, res) => {
  const d = validate(req.body, schema);
  if (await one('SELECT id FROM categories WHERE name = ? AND id <> ?', [d.name, req.params.id])) throw new HttpError(422, 'Please correct the highlighted fields.', { name: 'That category already exists.' });
  const r = await run('UPDATE categories SET name=?, description=? WHERE id=?', [d.name, d.description ?? null, req.params.id]);
  if (!r.affectedRows) throw new HttpError(404, 'Category not found.');
  await logActivity(req, 'Category updated', d.name);
  res.json({ message: 'Category updated.' });
});
exports.remove = asyncHandler(async (req, res) => {
  const c = await one('SELECT name, (SELECT COUNT(*) FROM products WHERE category_id = categories.id) AS n FROM categories WHERE id = ?', [req.params.id]);
  if (!c) throw new HttpError(404, 'Category not found.');
  if (c.n > 0) throw new HttpError(409, `“${c.name}” is used by ${c.n} product(s). Move or remove those products first.`);
  await run('DELETE FROM categories WHERE id = ?', [req.params.id]);
  await logActivity(req, 'Category deleted', c.name);
  res.json({ message: 'Category deleted.' });
});
