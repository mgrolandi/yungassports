# Cantina · Stock y Ventas

App web para manejar el stock y las ventas de la cantina en el momento: se
carga lo que va pidiendo cada persona, se cierra la cuenta y el stock se
descuenta solo.

## Cómo correrla

```bash
npm install
npm start
```

Después abrí `http://localhost:4000` en el navegador (funciona bien en
celular/tablet también, dentro de la misma red).

Para desarrollo, con recarga automática al guardar cambios:

```bash
npm run dev
```

## Cómo funciona

### Pantalla "Venta"

- A la izquierda está el catálogo: buscador por nombre, filtro por categoría
  (Bebidas sin alcohol, Bebidas con alcohol, Comida, Promos, Kiosko, Asador)
  y las tarjetas de producto con precio y stock disponible.
- A la derecha están las **cuentas abiertas**. Podés tener varias al mismo
  tiempo (una por persona/mesa): tocás "+ Nueva cuenta", le ponés el nombre
  arriba del carrito, y cada vez que clickeás un producto del catálogo se
  suma a esa cuenta y **se descuenta del stock en el momento**.
- Con los botones `+`/`−` dentro de la cuenta podés ajustar cantidades (el
  stock se devuelve si sacás algo).
- Cuando la persona termina de pedir, tocás **"Cerrar cuenta"**: ahí queda
  registrada la venta con fecha y hora, y ves el total de todo lo que se
  llevó. "Cancelar" descarta la cuenta completa y devuelve el stock
  reservado.

### Pantalla "Administración"

Para cargar o corregir precios y stock, y dar de alta productos nuevos. Cada
sabor/variante de un mismo producto (por ejemplo cada gusto de Aquarius) es
un **item independiente**, con su propio stock y precio, tal como pediste.

### Pantalla "Historial"

Elegís una fecha (o la seleccionás del desplegable de fechas con ventas) y
ves cada cuenta cerrada ese día con sus items, más el total facturado y la
cantidad de cuentas.

## Datos precargados

El catálogo ya viene cargado con el menú completo que pasaste (bebidas,
comida, promos, kiosko y asador), con cada sabor desagregado como item
propio (101 productos en total). Dos cosas a tener en cuenta:

- **El stock inicial de todos los productos quedó en 0** porque no me
  pasaste las cantidades — cargalas desde "Administración" antes de
  empezar a vender.
- Papas Tafi 100gr tenía dos precios en la lista ($4.000 / $3.500) y no
  quedaba claro cuál correspondía a qué sabor, así que quedó cargado a
  $4.000 — corregilo si hace falta. Lo mismo con la variante de bebida de
  "Pizza especial + bebida", que no estaba especificada.

## Cómo está guardado

Todo se guarda en un archivo SQLite local (`data/cantina.db`), que se crea
solo la primera vez que corrés el servidor. No depende de internet ni de
ningún servicio externo para funcionar.

## Estructura

```
server/          Backend (Express + SQLite embebido de Node)
  routes/         Endpoints de categorías, productos, cuentas y ventas
  db.js           Esquema de la base
  seed.js         Carga inicial del menú
public/          Frontend (HTML/CSS/JS simple, sin build)
data/            Base de datos SQLite (se genera sola)
```
