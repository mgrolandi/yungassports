# Cantina · Stock y Ventas — contexto del proyecto

Sistema de anotación de ventas para la cantina de Yungas Sports. No es un
control de inventario: es un anotador rápido de lo que se va vendiendo
mientras la gente pide, para después pasar ese conteo a mano al sistema de
stock real del club.

## Qué hace

- **Venta**: catálogo con búsqueda por nombre y filtro por categoría
  (Bebidas sin alcohol, Bebidas con alcohol, Comida, Promos, Kiosko,
  Asador). Se clickea un producto para sumarlo a una "cuenta" (tab de una
  persona/mesa). Se pueden tener varias cuentas abiertas a la vez. Cada
  producto muestra un contador en vivo de "vendidos hoy". Al "Cerrar
  cuenta" queda registrada la venta con fecha/hora y el total.
- **Administración**: editar nombre/precio/categoría de productos y dar de
  alta productos nuevos. Cada sabor/variante de un mismo producto (ej.
  cada gusto de Aquarius) es un item independiente con su propio precio.
- **Historial**: por fecha, muestra un resumen agregado por producto
  (cantidad vendida + total) — pensado específicamente para trasladarlo al
  sistema de stock real — y el detalle de cada cuenta cerrada ese día.

No hay bloqueo por "sin stock": todos los productos son siempre
clickeables.

## Stack técnico

- **Backend**: Node.js + Express (`server/`), sin framework de build.
- **Base de datos**: PostgreSQL vía `pg`, conexión por `DATABASE_URL`
  (env var). El esquema se crea solo al arrancar (`server/db.js`) y el
  menú se siembra una sola vez si la tabla `products` está vacía
  (`server/seed.js`).
- **Frontend**: HTML/CSS/JS plano sin build (`public/`), servido como
  estático por el mismo Express. No hay separación de deploy entre front
  y back: es un solo proceso Node que sirve todo.
- Sin autenticación/login — cualquiera con la URL puede usarla.

## Dónde está desplegado

- **Hosting (app completa, front+back)**: Render, plan free, vía
  `render.yaml` (Blueprint). Se "duerme" a los 15 min sin uso; la primera
  visita después tarda 30-60s en responder. No pierde datos por esto.
- **Base de datos**: Supabase (plan free), proyecto de
  `yungassports@gmail.com`, project ref `gwsxkoeymwurgdsqioud`, región
  Canada (ca-central-1). Se usa la connection string del modo **"Session
  pooler"** (puerto 5432) — la conexión "Direct" es IPv6-only y Render no
  soporta salida IPv6, así que esa falla. El proyecto de Supabase pausa
  a los 7 días sin actividad (los datos no se borran, solo tarda ~30s
  extra en reactivarse).
- **Repo**: GitHub `mgrolandi/yungassports`.
- El `DATABASE_URL` está cargado como variable de entorno en Render (no
  vive en el repo). Localmente se usa un archivo `.env` (ver
  `.env.example`), que está gitignoreado.

## Decisiones / supuestos a tener en cuenta

- El menú se cargó completo desde la lista que pasó el usuario, con cada
  "varios sabores" desagregado como item propio.
- **Papas Tafi 100gr** tenía dos precios en la lista original ($4.000 /
  $3.500), quedó cargado a $4.000 por ambigüedad — confirmar con el
  usuario si hace falta corregir.
- La variante de bebida de "Pizza especial + bebida" no estaba
  especificada en la lista original, quedó como item único sin elegir
  bebida.
- No hay control de stock real a propósito (decisión explícita del
  usuario): la app es solo un contador de ventas, no un inventario.
