const express = require('express');
const db = require('../db');

const router = express.Router();

function displayName(p) {
  return p.variant ? `${p.base_name} (${p.variant})` : p.base_name;
}

router.get('/', (req, res) => {
  const { category, search, includeInactive } = req.query;

  let sql = `
    SELECT p.*, c.name AS category_name,
      COALESCE((
        SELECT SUM(ai.quantity)
        FROM account_items ai
        JOIN accounts a ON a.id = ai.account_id
        WHERE ai.product_id = p.id
          AND a.status != 'cancelled'
          AND substr(a.opened_at, 1, 10) = strftime('%Y-%m-%d', 'now')
      ), 0) AS sold_today
    FROM products p
    JOIN categories c ON c.id = p.category_id
    WHERE 1 = 1
  `;
  const params = [];

  if (!includeInactive) {
    sql += ' AND p.active = 1';
  }
  if (category) {
    sql += ' AND (c.id = ? OR c.name = ?)';
    params.push(category, category);
  }
  if (search) {
    sql += ' AND (p.base_name LIKE ? OR p.variant LIKE ?)';
    const term = `%${search}%`;
    params.push(term, term);
  }
  sql += ' ORDER BY c.sort_order ASC, p.base_name ASC, p.variant ASC';

  const rows = db.prepare(sql).all(...params);
  const products = rows.map((p) => ({ ...p, name: displayName(p) }));
  res.json(products);
});

router.post('/', (req, res) => {
  const { category_id, base_name, variant, unit, price } = req.body;
  if (!category_id || !base_name || price == null) {
    return res.status(400).json({ error: 'category_id, base_name y price son requeridos' });
  }
  const result = db
    .prepare(
      `INSERT INTO products (category_id, base_name, variant, unit, price, active)
       VALUES (?, ?, ?, ?, ?, 1)`
    )
    .run(category_id, base_name, variant || null, unit || 'unidad', price);
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ ...product, name: displayName(product), sold_today: 0 });
});

router.put('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Producto no encontrado' });

  const {
    category_id = existing.category_id,
    base_name = existing.base_name,
    variant = existing.variant,
    unit = existing.unit,
    price = existing.price,
    active = existing.active,
  } = req.body;

  db.prepare(
    `UPDATE products SET category_id = ?, base_name = ?, variant = ?, unit = ?, price = ?, active = ?
     WHERE id = ?`
  ).run(category_id, base_name, variant, unit, price, active ? 1 : 0, id);

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json({ ...product, name: displayName(product) });
});

router.delete('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Producto no encontrado' });
  // Baja lógica: preserva el historial de ventas que ya referencia este producto.
  db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(id);
  res.status(204).end();
});

module.exports = router;
