const express = require('express');
const { pool } = require('../db');

const router = express.Router();

function displayName(p) {
  return p.variant ? `${p.base_name} (${p.variant})` : p.base_name;
}

async function getAccountDetail(accountId) {
  const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [accountId]);
  const account = accountResult.rows[0];
  if (!account) return null;

  const itemsResult = await pool.query(
    `SELECT ai.id, ai.product_id, ai.quantity, ai.unit_price, p.base_name, p.variant, p.unit
     FROM account_items ai
     JOIN products p ON p.id = ai.product_id
     WHERE ai.account_id = $1
     ORDER BY ai.id ASC`,
    [accountId]
  );
  const items = itemsResult.rows.map((it) => ({
    ...it,
    name: displayName(it),
    subtotal: it.quantity * it.unit_price,
  }));

  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { ...account, items, total };
}

router.get('/', async (req, res, next) => {
  try {
    const { status } = req.query;
    const result = status
      ? await pool.query('SELECT id FROM accounts WHERE status = $1 ORDER BY id ASC', [status])
      : await pool.query('SELECT id FROM accounts ORDER BY id ASC');
    const accounts = await Promise.all(result.rows.map((r) => getAccountDetail(r.id)));
    res.json(accounts);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const detail = await getAccountDetail(req.params.id);
    if (!detail) return res.status(404).json({ error: 'Cuenta no encontrada' });
    res.json(detail);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const openCountResult = await pool.query("SELECT COUNT(*) AS n FROM accounts WHERE status = 'open'");
    const openCount = Number(openCountResult.rows[0].n);
    const label = (req.body && req.body.label) || `Cliente ${openCount + 1}`;
    const result = await pool.query(
      "INSERT INTO accounts (label, status, opened_at) VALUES ($1, 'open', $2) RETURNING id",
      [label, new Date().toISOString()]
    );
    res.status(201).json(await getAccountDetail(result.rows[0].id));
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [id]);
    const account = accountResult.rows[0];
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
    if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

    const label = (req.body && req.body.label) ? String(req.body.label).trim() : account.label;
    await pool.query('UPDATE accounts SET label = $1 WHERE id = $2', [label || account.label, id]);
    res.json(await getAccountDetail(id));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/items', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { product_id } = req.body;
    const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [id]);
    const account = accountResult.rows[0];
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
    if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

    const productResult = await pool.query('SELECT * FROM products WHERE id = $1 AND active = true', [product_id]);
    const product = productResult.rows[0];
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });

    const existingResult = await pool.query(
      'SELECT * FROM account_items WHERE account_id = $1 AND product_id = $2',
      [id, product.id]
    );
    const existing = existingResult.rows[0];
    if (existing) {
      await pool.query('UPDATE account_items SET quantity = quantity + 1 WHERE id = $1', [existing.id]);
    } else {
      await pool.query(
        'INSERT INTO account_items (account_id, product_id, quantity, unit_price) VALUES ($1, $2, 1, $3)',
        [id, product.id, product.price]
      );
    }

    res.json(await getAccountDetail(id));
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/items/:productId', async (req, res, next) => {
  try {
    const { id, productId } = req.params;
    const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [id]);
    const account = accountResult.rows[0];
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
    if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

    const existingResult = await pool.query(
      'SELECT * FROM account_items WHERE account_id = $1 AND product_id = $2',
      [id, productId]
    );
    const existing = existingResult.rows[0];
    if (!existing) return res.status(404).json({ error: 'Ese producto no está en la cuenta' });

    if (existing.quantity <= 1) {
      await pool.query('DELETE FROM account_items WHERE id = $1', [existing.id]);
    } else {
      await pool.query('UPDATE account_items SET quantity = quantity - 1 WHERE id = $1', [existing.id]);
    }

    res.json(await getAccountDetail(id));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/close', async (req, res, next) => {
  try {
    const { id } = req.params;
    const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [id]);
    const account = accountResult.rows[0];
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
    if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

    await pool.query("UPDATE accounts SET status = 'closed', closed_at = $1 WHERE id = $2", [
      new Date().toISOString(),
      id,
    ]);
    res.json(await getAccountDetail(id));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', async (req, res, next) => {
  try {
    const { id } = req.params;
    const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [id]);
    const account = accountResult.rows[0];
    if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
    if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

    await pool.query('DELETE FROM account_items WHERE account_id = $1', [id]);
    await pool.query("UPDATE accounts SET status = 'cancelled', closed_at = $1 WHERE id = $2", [
      new Date().toISOString(),
      id,
    ]);
    res.json(await getAccountDetail(id));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
