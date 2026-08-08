const express = require('express');
const { pool } = require('../db');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query('SELECT id, name, sort_order FROM categories ORDER BY sort_order ASC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
