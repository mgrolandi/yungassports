const express = require('express');
const { pool } = require('../db');

const router = express.Router();

function displayName(p) {
  return p.variant ? `${p.base_name} (${p.variant})` : p.base_name;
}

router.get('/', async (req, res, next) => {
  try {
    const { category, search, includeInactive } = req.query;

    let sql = `
      SELECT p.*, c.name AS category_name,
        COALESCE((
          SELECT SUM(ai.quantity)
          FROM account_items ai
          JOIN accounts a ON a.id = ai.account_id
          WHERE ai.product_id = p.id
            AND a.status != 'cancelled'
            AND to_char(a.opened_at, 'YYYY-MM-DD') = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
        ), 0) AS sold_today
      FROM products p
      JOIN categories c ON c.id = p.category_id
      WHERE 1 = 1
    `;
    const params = [];

    if (!includeInactive) {
      sql += ' AND p.active = true';
    }
    if (category) {
      params.push(category);
      sql += ` AND (c.id::text = $${params.length} OR c.name = $${params.length})`;
    }
    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (p.base_name ILIKE $${params.length} OR p.variant ILIKE $${params.length})`;
    }
    sql += ' ORDER BY c.sort_order ASC, p.base_name ASC, p.variant ASC';

    const result = await pool.query(sql, params);
    const products = result.rows.map((p) => ({ ...p, name: displayName(p), sold_today: Number(p.sold_today) }));
    res.json(products);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { category_id, base_name, variant, unit, price } = req.body;
    if (!category_id || !base_name || price == null) {
      return res.status(400).json({ error: 'category_id, base_name y price son requeridos' });
    }
    const result = await pool.query(
      `INSERT INTO products (category_id, base_name, variant, unit, price, active)
       VALUES ($1, $2, $3, $4, $5, true) RETURNING *`,
      [category_id, base_name, variant || null, unit || 'unidad', price]
    );
    const product = result.rows[0];
    res.status(201).json({ ...product, name: displayName(product), sold_today: 0 });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const existingResult = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
    const existing = existingResult.rows[0];
    if (!existing) return res.status(404).json({ error: 'Producto no encontrado' });

    const {
      category_id = existing.category_id,
      base_name = existing.base_name,
      variant = existing.variant,
      unit = existing.unit,
      price = existing.price,
      active = existing.active,
    } = req.body;

    const result = await pool.query(
      `UPDATE products SET category_id = $1, base_name = $2, variant = $3, unit = $4, price = $5, active = $6
       WHERE id = $7 RETURNING *`,
      [category_id, base_name, variant, unit, price, !!active, id]
    );
    const product = result.rows[0];
    res.json({ ...product, name: displayName(product) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const existingResult = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
    if (!existingResult.rows[0]) return res.status(404).json({ error: 'Producto no encontrado' });
    // Baja lógica: preserva el historial de ventas que ya referencia este producto.
    await pool.query('UPDATE products SET active = false WHERE id = $1', [id]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
