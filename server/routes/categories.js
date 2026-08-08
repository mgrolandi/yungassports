const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/', (req, res) => {
  const categories = db
    .prepare('SELECT id, name, sort_order FROM categories ORDER BY sort_order ASC')
    .all();
  res.json(categories);
});

module.exports = router;
