const express = require('express');
const db = require('../db');

const router = express.Router();

function displayName(p) {
  return p.variant ? `${p.base_name} (${p.variant})` : p.base_name;
}

function getAccountDetail(accountId) {
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
  const items = db
    .prepare(
      `SELECT ai.id, ai.product_id, ai.quantity, ai.unit_price, p.base_name, p.variant, p.unit
       FROM account_items ai
       JOIN products p ON p.id = ai.product_id
       WHERE ai.account_id = ?
       ORDER BY ai.id ASC`
    )
    .all(accountId)
    .map((it) => ({ ...it, name: displayName(it), subtotal: it.quantity * it.unit_price }));
  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { ...account, items, total };
}

router.get('/dates', (req, res) => {
  const rows = db
    .prepare(
      `SELECT DISTINCT substr(closed_at, 1, 10) AS date
       FROM accounts WHERE status = 'closed' ORDER BY date DESC`
    )
    .all();
  res.json(rows.map((r) => r.date));
});

router.get('/', (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT id FROM accounts
       WHERE status = 'closed' AND substr(closed_at, 1, 10) = ?
       ORDER BY closed_at ASC`
    )
    .all(date);

  const accounts = rows.map((r) => getAccountDetail(r.id));
  const totalRevenue = accounts.reduce((sum, a) => sum + a.total, 0);

  res.json({ date, accounts, count: accounts.length, totalRevenue });
});

module.exports = router;
