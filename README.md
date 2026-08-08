# Cantina · Stock y Ventas

App web para anotar rápido lo que se va vendiendo en la cantina, mientras la
persona pide, y después pasar ese conteo al sistema real de stock.

## Cómo correrla localmente

Necesita una base Postgres (ver más abajo cómo conseguir una gratis). Con la
cadena de conexión a mano:

```bash
cp .env.example .env   # y pegá ahí tu DATABASE_URL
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

Los datos viven en una base **Postgres**, no en un archivo local — así el
hosting gratuito no te borra la información cada vez que el servidor
reinicia o "duerme" por inactividad (con SQLite en un archivo local sí
pasaría). Al arrancar, el servidor crea las tablas solas si no existen y
carga el menú la primera vez.

## Ponerla online gratis (Supabase + Render)

Esto son dos cuentas gratis, sin tarjeta, que tenés que crear vos — no hay
forma de hacerlo por vos sin acceso a tu cuenta. Una vez creadas, tardás
un par de minutos:

1. **Base de datos (Supabase):**
   - Entrá a [supabase.com](https://supabase.com) → creá una cuenta gratis →
     "New Project" (elegí una contraseña para la base y guardala).
   - Andá a **Project Settings → Database → Connection string** y elegí el
     modo **"Session pooler"** (no "Direct connection" ni "Transaction
     pooler"). Es importante: la conexión "Direct connection" de Supabase
     hoy es solo IPv6 y Render no soporta salida IPv6, así que con esa te
     va a fallar la conexión. El "Session pooler" usa el mismo puerto
     `5432` pero es compatible con IPv4 y sostiene una conexión dedicada,
     que es justo lo que necesita esta app.
   - Copiá esa cadena (`postgres://postgres.xxxx:...@aws-0-...pooler.supabase.com:5432/postgres`)
     y reemplazá `[YOUR-PASSWORD]` por la contraseña que pusiste. Ese es tu
     `DATABASE_URL`.

2. **Hosting (Render):**
   - Entrá a [render.com](https://render.com) → creá una cuenta gratis.
   - "New +" → **"Blueprint"** → conectá este repositorio de GitHub
     (`mgrolandi/yungassports`, rama con la app). Render va a detectar el
     archivo `render.yaml` que ya está en el repo.
   - Cuando te pida la variable `DATABASE_URL`, pegá la connection string
     de Supabase del paso 1.
   - Dale "Deploy". A los pocos minutos te da una URL pública
     (`https://cantina-xxxx.onrender.com`) — esa es la que usás en la
     cantina desde cualquier celu/tablet con internet.

Notas:
- El plan free de Render "duerme" el servicio a los 15 minutos sin uso; la
  primera visita después de eso tarda 30-60 segundos en responder mientras
  arranca de nuevo. No afecta los datos guardados.
- El plan free de Supabase pausa el proyecto a los 7 días sin actividad.
  Los datos no se borran, pero tardás ~30 segundos extra la primera vez
  que se reactiva. Si la usás seguido no llega a pasar.

## Estructura

```
server/          Backend (Express + Postgres)
  routes/         Endpoints de categorías, productos, cuentas y ventas
  db.js           Conexión y esquema de la base
  seed.js         Carga inicial del menú
public/          Frontend (HTML/CSS/JS simple, sin build)
render.yaml      Blueprint para desplegar en Render con un click
```
