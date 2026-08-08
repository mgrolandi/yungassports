const { Pool, types } = require('pg');

// El driver devuelve NUMERIC como string por defecto (para no perder precisión);
// acá los precios son montos simples en pesos, así que conviene tenerlos como number.
types.setTypeParser(1700, (val) => parseFloat(val));

if (!process.env.DATABASE_URL) {
  throw new Error(
    'Falta la variable de entorno DATABASE_URL (cadena de conexión a Postgres).'
  );
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
});

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      base_name TEXT NOT NULL,
      variant TEXT,
      unit TEXT NOT NULL DEFAULT 'unidad',
      price NUMERIC NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id SERIAL PRIMARY KEY,
      label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      opened_at TIMESTAMP NOT NULL,
      closed_at TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS account_items (
      id SERIAL PRIMARY KEY,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL DEFAULT 0,
      unit_price NUMERIC NOT NULL
    );
  `);
}

module.exports = { pool, init };
