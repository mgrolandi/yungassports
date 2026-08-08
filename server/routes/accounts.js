const express = require('express');
const db = require('../db');

const router = express.Router();

function displayName(p) {
  return p.variant ? `${p.base_name} (${p.variant})` : p.base_name;
}

function getAccountDetail(accountId) {
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
  if (!account) return null;

  const items = db
    .prepare(
      `SELECT ai.id, ai.product_id, ai.quantity, ai.unit_price, p.base_name, p.variant, p.unit
       FROM account_items ai
       JOIN products p ON p.id = ai.product_id
       WHERE ai.account_id = ?
       ORDER BY ai.id ASC`
    )
    .all(accountId)
    .map((it) => ({
      ...it,
      name: displayName(it),
      subtotal: it.quantity * it.unit_price,
    }));

  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { ...account, items, total };
}

router.get('/', (req, res) => {
  const { status } = req.query;
  const rows = status
    ? db.prepare('SELECT id FROM accounts WHERE status = ? ORDER BY id ASC').all(status)
    : db.prepare('SELECT id FROM accounts ORDER BY id ASC').all();
  res.json(rows.map((r) => getAccountDetail(r.id)));
});

router.get('/:id', (req, res) => {
  const detail = getAccountDetail(req.params.id);
  if (!detail) return res.status(404).json({ error: 'Cuenta no encontrada' });
  res.json(detail);
});

router.post('/', (req, res) => {
  const openCount = db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE status = 'open'").get().n;
  const label = (req.body && req.body.label) || `Cliente ${openCount + 1}`;
  const result = db
    .prepare("INSERT INTO accounts (label, status, opened_at) VALUES (?, 'open', ?)")
    .run(label, new Date().toISOString());
  res.status(201).json(getAccountDetail(result.lastInsertRowid));
});

router.put('/:id', (req, res) => {
  const { id } = req.params;
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
  if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

  const label = (req.body && req.body.label) ? String(req.body.label).trim() : account.label;
  db.prepare('UPDATE accounts SET label = ? WHERE id = ?').run(label || account.label, id);
  res.json(getAccountDetail(id));
});

router.post('/:id/items', (req, res) => {
  const { id } = req.params;
  const { product_id } = req.body;
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
  if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

  const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(product_id);
  if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
  if (product.stock <= 0) return res.status(400).json({ error: 'Sin stock disponible' });

  db.prepare('UPDATE products SET stock = stock - 1 WHERE id = ?').run(product.id);

  const existing = db
    .prepare('SELECT * FROM account_items WHERE account_id = ? AND product_id = ?')
    .get(id, product.id);
  if (existing) {
    db.prepare('UPDATE account_items SET quantity = quantity + 1 WHERE id = ?').run(existing.id);
  } else {
    db.prepare(
      'INSERT INTO account_items (account_id, product_id, quantity, unit_price) VALUES (?, ?, 1, ?)'
    ).run(id, product.id, product.price);
  }

  res.json(getAccountDetail(id));
});

router.delete('/:id/items/:productId', (req, res) => {
  const { id, productId } = req.params;
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
  if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

  const existing = db
    .prepare('SELECT * FROM account_items WHERE account_id = ? AND product_id = ?')
    .get(id, productId);
  if (!existing) return res.status(404).json({ error: 'Ese producto no está en la cuenta' });

  db.prepare('UPDATE products SET stock = stock + 1 WHERE id = ?').run(productId);

  if (existing.quantity <= 1) {
    db.prepare('DELETE FROM account_items WHERE id = ?').run(existing.id);
  } else {
    db.prepare('UPDATE account_items SET quantity = quantity - 1 WHERE id = ?').run(existing.id);
  }

  res.json(getAccountDetail(id));
});

router.post('/:id/close', (req, res) => {
  const { id } = req.params;
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
  if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

  db.prepare("UPDATE accounts SET status = 'closed', closed_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    id
  );
  res.json(getAccountDetail(id));
});

router.post('/:id/cancel', (req, res) => {
  const { id } = req.params;
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!account) return res.status(404).json({ error: 'Cuenta no encontrada' });
  if (account.status !== 'open') return res.status(400).json({ error: 'La cuenta ya está cerrada' });

  const items = db.prepare('SELECT * FROM account_items WHERE account_id = ?').all(id);
  const restoreStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?');
  for (const it of items) restoreStock.run(it.quantity, it.product_id);

  db.prepare('DELETE FROM account_items WHERE account_id = ?').run(id);
  db.prepare("UPDATE accounts SET status = 'cancelled', closed_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    id
  );
  res.json(getAccountDetail(id));
});

module.exports = router;
