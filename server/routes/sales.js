const express = require('express');
const { pool } = require('../db');

const router = express.Router();

function displayName(p) {
  return p.variant ? `${p.base_name} (${p.variant})` : p.base_name;
}

async function getAccountDetail(accountId) {
  const accountResult = await pool.query('SELECT * FROM accounts WHERE id = $1', [accountId]);
  const account = accountResult.rows[0];
  const itemsResult = await pool.query(
    `SELECT ai.id, ai.product_id, ai.quantity, ai.unit_price, p.base_name, p.variant, p.unit
     FROM account_items ai
     JOIN products p ON p.id = ai.product_id
     WHERE ai.account_id = $1
     ORDER BY ai.id ASC`,
    [accountId]
  );
  const items = itemsResult.rows.map((it) => ({ ...it, name: displayName(it), subtotal: it.quantity * it.unit_price }));
  const total = items.reduce((sum, it) => sum + it.subtotal, 0);
  return { ...account, items, total };
}

router.get('/dates', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT to_char(closed_at, 'YYYY-MM-DD') AS date
       FROM accounts WHERE status = 'closed' ORDER BY date DESC`
    );
    res.json(result.rows.map((r) => r.date));
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const idsResult = await pool.query(
      `SELECT id FROM accounts
       WHERE status = 'closed' AND to_char(closed_at, 'YYYY-MM-DD') = $1
       ORDER BY closed_at ASC`,
      [date]
    );

    const accounts = await Promise.all(idsResult.rows.map((r) => getAccountDetail(r.id)));
    const totalRevenue = accounts.reduce((sum, a) => sum + a.total, 0);

    const summaryResult = await pool.query(
      `SELECT p.id AS product_id, p.base_name, p.variant, p.unit, c.name AS category_name,
              SUM(ai.quantity) AS quantity, SUM(ai.quantity * ai.unit_price) AS revenue
       FROM account_items ai
       JOIN accounts a ON a.id = ai.account_id
       JOIN products p ON p.id = ai.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE a.status = 'closed' AND to_char(a.closed_at, 'YYYY-MM-DD') = $1
       GROUP BY p.id, p.base_name, p.variant, p.unit, c.name
       ORDER BY quantity DESC`,
      [date]
    );
    const summary = summaryResult.rows.map((r) => ({
      ...r,
      quantity: Number(r.quantity),
      name: displayName(r),
    }));

    res.json({ date, accounts, count: accounts.length, totalRevenue, summary });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
