const path = require('node:path');
const express = require('express');

const seed = require('./seed');
const categoriesRouter = require('./routes/categories');
const productsRouter = require('./routes/products');
const accountsRouter = require('./routes/accounts');
const salesRouter = require('./routes/sales');

seed();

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
app.listen(PORT, () => {
  console.log(`Cantina corriendo en http://localhost:${PORT}`);
});
