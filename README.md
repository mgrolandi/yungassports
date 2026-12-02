# Yungas Sports

App de los socios de Yungas Sports (Hugo, Pancho, Gerardo y Gunther):

- **Caja diaria** traída de ATC (atcsports.io) cada hora: cobrado por medio de pago, canchas, cantina, egresos de caja y cierres de caja por turno. El día va de 05:00 a 05:00.
- **Egresos del club** pagados por fuera de la caja, con **reintegros a socios** (lo que pone un socio queda como deuda del club).
- **Gastos del mes**: servicios (EDET, SAT, etc.) y compras en cuotas.

Armada a partir del módulo La Solano de la app FINANZAS.

## Estructura

- `backend/`: Node + Express + PostgreSQL. Crea sus tablas y los socios solo al arrancar (`src/schema.sql`).
- `frontend/`: React + Vite.
- Socios, empleados y conceptos: `backend/src/config.js` y `frontend/src/utils/config.jsx` (tienen que coincidir).

## Ingreso

Cada socio toca su nombre y pone un PIN de 4 números. La primera vez que entra, el PIN que escribe queda como suyo.

## Despliegue

**Railway** (proyecto con el backend de este repo, carpeta `backend`, y una base PostgreSQL). Variables del backend:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | la referencia a la base de Railway |
| `JWT_SECRET` | un texto largo y secreto |
| `CLIENT_URL` | la dirección del frontend en Vercel |
| `ATC_EMAIL`, `ATC_CLAVE` | usuario de ATC de Yungas |
| `ATC_CLUB_ID` | número de club de Yungas en ATC |
| `ATC_DESDE` | primer día a traer de ATC (AAAA-MM-DD) |
| `PLANILLA_TOKEN` | opcional, para una planilla de Google |

**Vercel** (carpeta `frontend`). Variable: `VITE_API_URL` = dirección del backend en Railway.

## Local

```
cd backend  && npm install && npm run dev
cd frontend && npm install && npm run dev
```
