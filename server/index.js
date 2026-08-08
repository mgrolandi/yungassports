const path = require('node:path');
require('dotenv').config();
const express = require('express');

const { init } = require('./db');
const seed = require('./seed');
const categoriesRouter = require('./routes/categories');
const productsRouter = require('./routes/products');
const accountsRouter = require('./routes/accounts');
const salesRouter = require('./routes/sales');

const app = express();
app.use(express.json());

app.use('/api/categories', categoriesRouter);
app.use('/api/products', productsRouter);
app.use('/api/accounts', accountsRouter);
app.use('/api/sales', salesRouter);

app.use(express.static(path.join(__dirname, '..', 'public')));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const PORT = process.env.PORT || 4000;

(async () => {
  await init();
  await seed();
  app.listen(PORT, () => {
    console.log(`Cantina corriendo en http://localhost:${PORT}`);
  });
})().catch((err) => {
  console.error('No se pudo iniciar el servidor:', err);
  process.exit(1);
});
