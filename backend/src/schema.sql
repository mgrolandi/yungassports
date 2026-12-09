-- Esquema de Yungas Sports. Se aplica solo al arrancar (es idempotente).
-- Los nombres de socios, empleados y conceptos se validan en el código (src/config.js),
-- no con restricciones de la base, para poder sumarlos sin migraciones.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Socios. pin_hash queda vacío hasta que cada uno elige su PIN la primera vez que entra.
CREATE TABLE IF NOT EXISTS usuarios (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     TEXT        NOT NULL UNIQUE,
  color      TEXT        NOT NULL DEFAULT '#0ea5e9',
  pin_hash   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Egresos del club: los paga el club (efectivo / mp / uala) o los pone un socio.
-- Lo que pone un socio queda como deuda del club y se cancela con reintegros.
CREATE TABLE IF NOT EXISTS egresos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha       DATE          NOT NULL DEFAULT CURRENT_DATE,
  categoria   TEXT          NOT NULL,
  descripcion TEXT,
  monto       NUMERIC(15,2) NOT NULL DEFAULT 0,
  monto_usd   NUMERIC(15,2) NOT NULL DEFAULT 0,
  origen      TEXT          NOT NULL CHECK (origen IN ('club','socio')),
  cuenta      TEXT,
  socio       TEXT,
  empleado    TEXT,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (monto >= 0 AND monto_usd >= 0 AND (monto > 0 OR monto_usd > 0)),
  CHECK ((origen = 'club'  AND cuenta IS NOT NULL AND socio IS NULL) OR
         (origen = 'socio' AND socio  IS NOT NULL AND cuenta IS NULL))
);

CREATE TABLE IF NOT EXISTS reintegros (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha       DATE          NOT NULL DEFAULT CURRENT_DATE,
  socio       TEXT          NOT NULL,
  cuenta      TEXT          NOT NULL,
  monto       NUMERIC(15,2) NOT NULL DEFAULT 0,
  monto_usd   NUMERIC(15,2) NOT NULL DEFAULT 0,
  descripcion TEXT,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK (monto >= 0 AND monto_usd >= 0 AND (monto > 0 OR monto_usd > 0))
);

-- Compras en cuotas y servicios mensuales. egreso_id != NULL => pagado.
CREATE TABLE IF NOT EXISTS cuotas_planes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  descripcion TEXT          NOT NULL,
  categoria   TEXT          NOT NULL,
  moneda      TEXT          NOT NULL CHECK (moneda IN ('ARS','USD')),
  monto_total NUMERIC(15,2) NOT NULL CHECK (monto_total > 0),
  cantidad    INT           NOT NULL CHECK (cantidad BETWEEN 1 AND 120),
  primer_mes  DATE          NOT NULL,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mensuales (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo       TEXT          NOT NULL CHECK (tipo IN ('servicio','cuota')),
  servicio   TEXT,
  plan_id    UUID          REFERENCES cuotas_planes(id) ON DELETE CASCADE,
  nro        INT,
  mes        DATE          NOT NULL,
  monto      NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (monto >= 0),
  monto_usd  NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (monto_usd >= 0),
  egreso_id  UUID          REFERENCES egresos(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CHECK ((tipo = 'servicio' AND servicio IS NOT NULL AND plan_id IS NULL) OR
         (tipo = 'cuota'    AND plan_id  IS NOT NULL AND nro IS NOT NULL AND servicio IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS mensuales_servicio_mes ON mensuales (servicio, mes) WHERE tipo = 'servicio';
CREATE UNIQUE INDEX IF NOT EXISTS mensuales_cuota_nro    ON mensuales (plan_id, nro)  WHERE tipo = 'cuota';

-- Caja diaria armada a partir de ATC (services/atcCaja.js). fecha = día de 05:00 a 05:00.
CREATE TABLE IF NOT EXISTS caja_diaria (
  fecha       DATE        PRIMARY KEY,
  resumen     JSONB       NOT NULL,
  actualizado TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Stock de mercadería.
-- Stock actual = último conteo + compras (ATC y cargadas a mano) − ventas de ATC, desde el día del conteo.
CREATE TABLE IF NOT EXISTS stock_productos (
  concepto     TEXT          PRIMARY KEY,         -- nombre del producto tal como figura en ATC
  conteo       NUMERIC(12,2),                     -- unidades contadas
  conteo_fecha DATE,                              -- el conteo vale al inicio de ese día (antes de abrir)
  minimo       NUMERIC(12,2) NOT NULL DEFAULT 0,  -- avisar cuando quede esto o menos
  actualizado  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS stock_movimientos (
  id         SERIAL        PRIMARY KEY,
  concepto   TEXT          NOT NULL,
  fecha      DATE          NOT NULL,
  cantidad   NUMERIC(12,2) NOT NULL,              -- compra: positivo; ajuste: + o −
  monto      NUMERIC(14,2),                       -- lo que se pagó (compras), opcional
  tipo       TEXT          NOT NULL DEFAULT 'compra',
  nota       TEXT,
  usuario    TEXT,
  created_at TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
