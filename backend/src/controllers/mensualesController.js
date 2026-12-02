import pool, { query } from '../utils/db.js';
import { CATEGORIAS, INSERT_EGRESO, egresoParams, validarEgreso, num } from './egresosController.js';

import { SERVICIOS, NOMBRES_SERVICIOS as NOMBRES } from '../config.js';
export { SERVICIOS };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Conceptos que puede tener una compra en cuotas (empleados necesita empleado, no aplica)
const CATEGORIAS_CUOTAS = CATEGORIAS.filter(c => c !== 'empleados');

// 'YYYY-MM' -> 'YYYY-MM-01'
const mesValido = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
const mesDate   = m => `${m}-01`;
const mesLabel  = m => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

const SELECT_ROWS = `
  SELECT m.id, m.tipo, m.servicio, m.plan_id, m.nro, to_char(m.mes, 'YYYY-MM') AS mes,
         m.monto::float AS monto, m.monto_usd::float AS monto_usd, m.egreso_id,
         p.descripcion AS plan_descripcion, p.cantidad AS plan_cantidad, p.moneda AS plan_moneda, p.categoria AS plan_categoria,
         to_char(e.fecha, 'YYYY-MM-DD') AS pago_fecha, e.origen AS pago_origen, e.cuenta AS pago_cuenta, e.socio AS pago_socio
  FROM mensuales m
  LEFT JOIN cuotas_planes p ON p.id = m.plan_id
  LEFT JOIN egresos       e ON e.id = m.egreso_id`;

export async function getMes(req, res, next) {
  const mes = mesValido(req.query.mes) ? req.query.mes : new Date().toISOString().slice(0, 7);
  try {
    const [delMes, ultimos, atrasados, planes] = await Promise.all([
      query(`${SELECT_ROWS} WHERE m.mes = $1 ORDER BY m.tipo DESC, p.descripcion, m.nro`, [mesDate(mes)]),
      // último monto cargado de cada servicio antes de este mes, como sugerencia
      query(`SELECT DISTINCT ON (servicio) servicio, monto::float AS monto, monto_usd::float AS monto_usd
             FROM mensuales WHERE tipo = 'servicio' AND mes < $1 AND (monto > 0 OR monto_usd > 0)
             ORDER BY servicio, mes DESC`, [mesDate(mes)]),
      query(`${SELECT_ROWS} WHERE m.mes < $1 AND m.egreso_id IS NULL
             AND (m.tipo = 'cuota' OR m.monto > 0 OR m.monto_usd > 0)
             ORDER BY m.mes, m.tipo DESC, p.descripcion, m.nro`, [mesDate(mes)]),
      query(`SELECT p.id, p.descripcion, p.categoria, p.moneda, p.monto_total::float AS monto_total, p.cantidad,
                    to_char(p.primer_mes, 'YYYY-MM') AS primer_mes,
                    COUNT(m.egreso_id)::int AS pagadas
             FROM cuotas_planes p LEFT JOIN mensuales m ON m.plan_id = p.id
             GROUP BY p.id ORDER BY p.created_at DESC`),
    ]);

    const servicios = SERVICIOS.map(servicio => {
      const row = delMes.rows.find(r => r.tipo === 'servicio' && r.servicio === servicio);
      const sug = ultimos.rows.find(r => r.servicio === servicio);
      return {
        ...(row || { id: null, tipo: 'servicio', servicio, mes, monto: 0, monto_usd: 0, egreso_id: null }),
        nombre: NOMBRES[servicio],
        sugerido: sug ? { monto: sug.monto, monto_usd: sug.monto_usd } : null,
      };
    });
    const cuotas = delMes.rows.filter(r => r.tipo === 'cuota');
    const atr = atrasados.rows.map(r => ({ ...r, nombre: r.tipo === 'servicio' ? NOMBRES[r.servicio] : null }));
    res.json({ mes, servicios, cuotas, atrasados: atr, planes: planes.rows });
  } catch (err) { next(err); }
}

// Carga/actualiza el monto de un servicio para un mes (antes de pagarlo)
export async function setMontoServicio(req, res, next) {
  const { servicio, mes, monto, monto_usd } = req.body;
  if (!SERVICIOS.includes(servicio)) return res.status(400).json({ error: 'Servicio inválido' });
  if (!mesValido(mes))               return res.status(400).json({ error: 'Mes inválido' });
  if (num(monto) < 0 || num(monto_usd) < 0) return res.status(400).json({ error: 'Monto inválido' });
  try {
    const { rows: [r] } = await query(
      `INSERT INTO mensuales (tipo, servicio, mes, monto, monto_usd) VALUES ('servicio', $1, $2, $3, $4)
       ON CONFLICT (servicio, mes) WHERE tipo = 'servicio'
       DO UPDATE SET monto = EXCLUDED.monto, monto_usd = EXCLUDED.monto_usd
       WHERE mensuales.egreso_id IS NULL
       RETURNING *`, [servicio, mesDate(mes), num(monto), num(monto_usd)]);
    if (!r) return res.status(409).json({ error: 'Ese mes ya está pagado' });
    res.json(r);
  } catch (err) { next(err); }
}

// Marca pagado un mes de servicio ({servicio, mes}) o una cuota ({id}) creando el egreso
export async function pagar(req, res, next) {
  const b = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let row;
    if (b.id) {
      ({ rows: [row] } = await client.query(
        `SELECT m.*, to_char(m.mes, 'YYYY-MM') AS mes_str, p.descripcion AS plan_descripcion, p.cantidad, p.categoria AS plan_categoria
         FROM mensuales m LEFT JOIN cuotas_planes p ON p.id = m.plan_id
         WHERE m.id = $1 FOR UPDATE OF m`, [b.id]));
      if (!row) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'No encontrado' }); }
    } else {
      if (!SERVICIOS.includes(b.servicio) || !mesValido(b.mes)) {
        await client.query('ROLLBACK'); return res.status(400).json({ error: 'Servicio o mes inválido' });
      }
      ({ rows: [row] } = await client.query(
        `INSERT INTO mensuales (tipo, servicio, mes) VALUES ('servicio', $1, $2)
         ON CONFLICT (servicio, mes) WHERE tipo = 'servicio' DO UPDATE SET servicio = EXCLUDED.servicio
         RETURNING *, to_char(mes, 'YYYY-MM') AS mes_str`, [b.servicio, mesDate(b.mes)]));
      await client.query('SELECT 1 FROM mensuales WHERE id = $1 FOR UPDATE', [row.id]);
    }
    if (row.egreso_id) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Ya está pagado' }); }

    const egreso = {
      fecha: b.fecha, monto: b.monto, monto_usd: b.monto_usd,
      origen: b.origen, cuenta: b.cuenta, socio: b.socio,
      categoria: row.tipo === 'servicio' ? row.servicio : row.plan_categoria,
      descripcion: row.tipo === 'servicio'
        ? `${NOMBRES[row.servicio]} ${mesLabel(row.mes_str)}`
        : `${row.plan_descripcion} (cuota ${row.nro}/${row.cantidad})`,
    };
    const error = validarEgreso(egreso);
    if (error) { await client.query('ROLLBACK'); return res.status(400).json({ error }); }

    const { rows: [e] } = await client.query(INSERT_EGRESO, egresoParams(egreso));
    await client.query(
      'UPDATE mensuales SET egreso_id = $1, monto = $2, monto_usd = $3 WHERE id = $4',
      [e.id, num(egreso.monto), num(egreso.monto_usd), row.id]);
    await client.query('COMMIT');
    res.status(201).json(e);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { client.release(); }
}

// Desmarca el pago: borra el egreso creado (el mes/cuota vuelve a quedar pendiente)
export async function despagar(req, res, next) {
  try {
    const { rows: [m] } = await query('SELECT egreso_id FROM mensuales WHERE id = $1', [req.params.id]);
    if (!m) return res.status(404).json({ error: 'No encontrado' });
    if (m.egreso_id) await query('DELETE FROM egresos WHERE id = $1', [m.egreso_id]);
    res.status(204).end();
  } catch (err) { next(err); }
}

export async function createPlan(req, res, next) {
  const { descripcion, categoria, moneda, monto_total, cantidad, primer_mes } = req.body;
  const total = num(monto_total), n = Number(cantidad);
  if (!String(descripcion || '').trim())        return res.status(400).json({ error: 'Ingresá una descripción' });
  if (!CATEGORIAS_CUOTAS.includes(categoria))   return res.status(400).json({ error: 'Concepto inválido' });
  if (!['ARS', 'USD'].includes(moneda))         return res.status(400).json({ error: 'Moneda inválida' });
  if (!(total > 0))                             return res.status(400).json({ error: 'Ingresá el monto total' });
  if (!Number.isInteger(n) || n < 1 || n > 120) return res.status(400).json({ error: 'Cantidad de cuotas inválida' });
  if (!mesValido(primer_mes))                   return res.status(400).json({ error: 'Elegí el mes de la primera cuota' });

  // cuotas iguales; la última absorbe el redondeo
  const base = Math.floor((total / n) * 100) / 100;
  const montos = Array.from({ length: n }, (_, i) => i < n - 1 ? base : Math.round((total - base * (n - 1)) * 100) / 100);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [p] } = await client.query(
      `INSERT INTO cuotas_planes (descripcion, categoria, moneda, monto_total, cantidad, primer_mes)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [String(descripcion).trim(), categoria, moneda, total, n, mesDate(primer_mes)]);
    for (let i = 0; i < n; i++) {
      await client.query(
        `INSERT INTO mensuales (tipo, plan_id, nro, mes, monto, monto_usd)
         VALUES ('cuota', $1, $2, ($3::date + make_interval(months => $4))::date, $5, $6)`,
        [p.id, i + 1, mesDate(primer_mes), i, moneda === 'ARS' ? montos[i] : 0, moneda === 'USD' ? montos[i] : 0]);
    }
    await client.query('COMMIT');
    res.status(201).json(p);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally { client.release(); }
}

// Borra el plan y sus cuotas pendientes; las cuotas ya pagadas quedan como egresos
export async function deletePlan(req, res, next) {
  try {
    const { rowCount } = await query('DELETE FROM cuotas_planes WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'No encontrado' });
    res.status(204).end();
  } catch (err) { next(err); }
}
