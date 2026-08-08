# Cantina · Stock y Ventas

App web para anotar rápido lo que se va vendiendo en la cantina, mientras la
persona pide, y después pasar ese conteo al sistema real de stock.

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
  y las tarjetas de producto con precio y un contador de **"Vendidos hoy"**
  que se actualiza solo a medida que se va clickeando.
- A la derecha están las **cuentas abiertas**. Podés tener varias al mismo
  tiempo (una por persona/mesa): tocás "+ Nueva cuenta", le ponés el nombre
  arriba del carrito, y cada vez que clickeás un producto del catálogo se
  suma a esa cuenta.
- Con los botones `+`/`−` dentro de la cuenta podés ajustar cantidades.
- Cuando la persona termina de pedir, tocás **"Cerrar cuenta"**: ahí queda
  registrada la venta con fecha y hora, y ves el total de todo lo que se
  llevó. "Cancelar" descarta la cuenta completa sin dejar registro (por si
  te equivocaste al abrirla).

No hay control de stock real ni bloqueo por "sin existencias": la idea es
que sea un anotador rápido durante el evento, no un inventario. El conteo
de "vendidos" es lo que después pasás a mano a tu sistema real.

### Pantalla "Administración"

Para corregir nombres, precios o dar de alta productos nuevos. Cada
sabor/variante de un mismo producto (por ejemplo cada gusto de Aquarius) es
un **item independiente**, tal como pediste. También se ve ahí cuánto se
vendió de cada uno en el día.

### Pantalla "Historial"

Elegís una fecha (o la seleccionás del desplegable de fechas con ventas) y
ves:

- Un **resumen por producto** (cantidad vendida y total) — pensado
  específicamente para trasladarlo a tu sistema de stock real.
- El detalle de cada cuenta cerrada ese día, con sus items.

## Datos precargados

El catálogo ya viene cargado con el menú completo que pasaste (bebidas,
comida, promos, kiosko y asador), con cada sabor desagregado como item
propio (101 productos en total).

Dos cosas a tener en cuenta:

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
