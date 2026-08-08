const db = require('./db');

const CATEGORIES = [
  'Bebidas sin alcohol',
  'Bebidas con alcohol',
  'Comida',
  'Promos',
  'Kiosko',
  'Asador',
];

// Cada producto con "variant" representa UN sabor/variedad puntual (ya
// desagregado). Los que no tienen sabor quedan con variant: null.
const PRODUCTS = {
  'Bebidas sin alcohol': [
    { base: 'Café', price: 2000 },
    { base: 'Levite 1.5L', variant: 'Pomelo', price: 4000 },
    { base: 'Levite 1.5L', variant: 'Manzana', price: 4000 },
    { base: 'Levite 1.5L', variant: 'Pera', price: 4000 },
    { base: 'Aquarius 1.5L', variant: 'Pomelo', price: 4500 },
    { base: 'Aquarius 1.5L', variant: 'Pera', price: 4500 },
    { base: 'Aquarius 1.5L', variant: 'Manzana', price: 4500 },
    { base: 'Aquarius 1.5L', variant: 'Limonada', price: 4500 },
    { base: 'Aquarius 1.5L', variant: 'Naranja', price: 4500 },
    { base: 'Ades 1L', variant: 'Manzana', price: 4000 },
    { base: 'Ades 1L', variant: 'Naranja', price: 4000 },
    { base: 'Ades 1L', variant: 'Durazno', price: 4000 },
    { base: 'Ades 1L', variant: 'Frutos tropicales', price: 4000 },
    { base: 'Ades 200ml', variant: 'Manzana', price: 1200 },
    { base: 'Ades 200ml', variant: 'Naranja', price: 1200 },
    { base: 'Ades 200ml', variant: 'Durazno', price: 1200 },
    { base: 'Ades 200ml', variant: 'Frutos tropicales', price: 1200 },
    { base: 'Ades 200ml', variant: 'Ananá', price: 1200 },
    { base: 'Cepita 300ml', variant: 'Naranja', price: 1700 },
    { base: 'Cepita 300ml', variant: 'Durazno', price: 1700 },
    { base: 'Cepita 1L', variant: 'Naranja', price: 3800 },
    { base: 'Coca-Cola 1L vidrio', variant: 'Línea', price: 4000 },
    { base: 'Coca-Cola 1L vidrio', variant: 'Zero', price: 4000 },
    { base: 'Coca-Cola 2L retornable', variant: 'Línea', price: 4500 },
    { base: 'Coca-Cola 2L retornable', variant: 'Zero', price: 4500 },
    { base: 'Sprite 2L retornable', price: 4500 },
    { base: 'Fanta naranja 2L retornable', price: 4500 },
    { base: 'Agua Benedictino sin gas 0.5L', price: 2000 },
    { base: 'Soda 2L', price: 2500 },
    { base: 'Agua Villa del Sur 2.25L', price: 2600 },
    { base: 'Powerade 0.5L', variant: 'Manzana', price: 4000 },
    { base: 'Powerade 0.5L', variant: 'Mountain Blast', price: 4000 },
    { base: 'Powerade 0.5L', variant: 'Uva', price: 4000 },
    { base: 'Powerade 0.5L', variant: 'Cool Citrus', price: 4000 },
    { base: 'Powerade 0.995L', variant: 'Mountain Blast', price: 6000 },
    { base: 'Powerade 0.995L', variant: 'Manzana', price: 6000 },
    { base: 'Powerade 0.995L', variant: 'Frutas tropicales', price: 6000 },
    { base: 'Monster Energy 473ml', variant: 'Green', price: 5500 },
    { base: 'Monster Energy 473ml', variant: 'Mango Loco', price: 5500 },
    { base: 'Monster Energy 473ml', variant: 'Watermelon', price: 5500 },
    { base: 'Monster Energy 473ml', variant: 'Pipeline Punch', price: 5500 },
    { base: 'Monster Energy 473ml', variant: 'Ultra', price: 5500 },
    { base: 'Full Sport', variant: 'Fresh Blu', price: 2600 },
    { base: 'Full Sport', variant: 'Frutos tropicales', price: 2600 },
    { base: 'Full Sport', variant: 'Manzana', price: 2600 },
  ],
  'Bebidas con alcohol': [
    { base: 'Cerveza Quilmes 1L', price: 5500 },
    { base: 'Cerveza Heineken 1L', price: 9500 },
    { base: 'Cerveza Salta Negra 1L', price: 6000 },
    { base: 'Cerveza Amstel Lager 1L', price: 6000 },
    { base: 'Vino Cordero', variant: 'Blanco', price: 8000 },
    { base: 'Vino Cordero', variant: 'Tinto', price: 8000 },
  ],
  Comida: [
    { base: 'Pizza muzzarella', price: 10000 },
    { base: 'Pizza especial', price: 12000 },
    { base: 'Pizza', variant: 'Calabresa', price: 13000 },
    { base: 'Pizza', variant: 'Fugazzeta', price: 13000 },
    { base: 'Pizza', variant: 'Napolitana', price: 13000 },
    { base: 'Pizza', variant: 'Cuatro quesos', price: 13000 },
    { base: 'Empanada (unidad)', variant: 'Carne', price: 1700 },
    { base: 'Empanada (unidad)', variant: 'Carne picante', price: 1700 },
    { base: 'Empanada (unidad)', variant: 'Pollo', price: 1700 },
    { base: 'Empanada (unidad)', variant: 'Caprese', price: 1700 },
    { base: 'Empanada (unidad)', variant: 'Ternera y queso', price: 1700 },
    { base: 'Empanadas (docena)', price: 18000, unit: 'docena' },
    { base: 'Sfija (unidad)', price: 1800 },
    { base: 'Sfijas (docena)', price: 19000, unit: 'docena' },
    { base: 'Papas Cono', price: 2000 },
    { base: 'Papas Porción Chica', price: 3000 },
    { base: 'Papas Porción Grande', price: 5000 },
    { base: 'Pancho', price: 1500 },
    { base: 'Promo 3 Panchos', price: 4000 },
  ],
  Promos: [
    { base: 'Pizza muzzarella + bebida', variant: 'Coca-Cola 1L', price: 13000 },
    { base: 'Pizza muzzarella + bebida', variant: 'Cerveza Quilmes 1L', price: 13000 },
    { base: 'Pizza especial + bebida', price: 14500 },
    { base: '12 empanadas carne + bebida', price: 21000, unit: 'docena+bebida' },
    { base: '12 empanadas pollo + bebida', price: 21000, unit: 'docena+bebida' },
    { base: '12 sfijas + bebida', price: 22000, unit: 'docena+bebida' },
    { base: 'Fernet promo (fernet + 2 cocas 1.5L)', price: 38000 },
  ],
  Kiosko: [
    { base: 'Barra Monky', variant: 'Negra', price: 1800 },
    { base: 'Barra Monky', variant: 'Blanca', price: 1800 },
    { base: 'Chicle Top Line Strong', price: 800 },
    { base: 'Chicle Beldent', variant: 'Tutti Frutti', price: 1200 },
    { base: 'Alfajor Fantoche', variant: 'Negro', price: 1500 },
    { base: 'Alfajor Fantoche', variant: 'Blanco', price: 1500 },
    { base: 'Bocadito Blibon', price: 400 },
    { base: 'Caramelos Freegells', variant: 'Cream', price: 500 },
    { base: 'Caramelos Freegells', variant: 'Menta', price: 500 },
    { base: 'Caramelos Freegells', variant: 'Eucalipto', price: 500 },
    { base: 'Chupetín Cosmos', price: 300 },
    { base: 'Chupetín Bola Loca', price: 300 },
    { base: 'Oblea Crispy', price: 800 },
    { base: 'Galletas Kukinas', price: 700 },
    { base: 'Tic Tac', price: 1000 },
    { base: 'Galletas Polvorita', price: 1000 },
    { base: 'Papas Fritas Crunch', price: 1500 },
    { base: 'Alfajor Rasta', price: 2000 },
    { base: 'Alfajor Smack', price: 1000 },
    { base: 'Barra Que Lo Paleo', price: 2200 },
    { base: 'Papas Tafi 100gr', variant: 'Sabor surtido', price: 4000 },
    { base: 'Papas Tafi 55-65gr', variant: 'Sabor surtido', price: 2200 },
  ],
  Asador: [
    { base: 'Uso de Asador (vajilla, cubiertos, limpieza)', price: 1500, unit: 'por persona' },
    { base: 'Bolsa Carbón 5kg', price: 5000 },
  ],
};

function seed() {
  const countRow = db.prepare('SELECT COUNT(*) AS n FROM products').get();
  if (countRow.n > 0) {
    console.log('Seed omitido: ya hay productos cargados.');
    return;
  }

  const insertCategory = db.prepare(
    'INSERT INTO categories (name, sort_order) VALUES (?, ?)'
  );
  const insertProduct = db.prepare(
    `INSERT INTO products (category_id, base_name, variant, unit, price, stock)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const categoryIds = {};
  CATEGORIES.forEach((name, idx) => {
    insertCategory.run(name, idx);
  });
  for (const row of db.prepare('SELECT id, name FROM categories').all()) {
    categoryIds[row.name] = row.id;
  }

  let total = 0;
  for (const categoryName of CATEGORIES) {
    const items = PRODUCTS[categoryName] || [];
    for (const item of items) {
      insertProduct.run(
        categoryIds[categoryName],
        item.base,
        item.variant || null,
        item.unit || 'unidad',
        item.price,
        0 // stock inicial en 0: cargalo desde la pantalla de administración
      );
      total += 1;
    }
  }
  console.log(`Seed completo: ${total} productos cargados en ${CATEGORIES.length} categorías.`);
}

module.exports = seed;

if (require.main === module) {
  seed();
}
