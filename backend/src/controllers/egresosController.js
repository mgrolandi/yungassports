import { query } from '../utils/db.js';

import { CATEGORIAS, CUENTAS, SOCIOS, EMPLEADOS } from '../config.js';
export { CATEGORIAS, CUENTAS, SOCIOS, EMPLEADOS };

// Cualquier socio que haya entrado con su PIN
export function soloSocios(req, res, next) {
  if (req.user?.id) return next();
  res.status(403).json({ error: 'Sin acceso' });
}

export const num = v => Number(v) || 0;
const montosValidos = b => num(b.monto) >= 0 && num(b.monto_usd) >= 0 && (num(b.monto) > 0 || num(b.monto_usd) > 0);

export function validarEgreso(b) {
  if (!CATEGORIAS.includes(b.categoria)) return 'Categoría inválida';
  if (b.categoria === 'otros' && !String(b.descripcion || '').trim()) return 'Para "otros" ingresá una descripción';
  if (b.categoria === 'empleados') {
    if (!EMPLEADOS.includes(b.empleado)) return 'Elegí el empleado';
    if (b.empleado === 'Otro' && !String(b.descripcion || '').trim()) return 'Para "Otro" empleado ingresá una descripción';
  }
  if (!montosValidos(b)) return 'Ingresá un monto en pesos o en dólares';
  if (b.origen === 'club')  { if (!CUENTAS.includes(b.cuenta)) return 'Elegí de qué cuenta del club sale'; }
  else if (b.origen === 'socio') { if (!SOCIOS.includes(b.socio)) return 'Elegí qué socio lo puso'; }
  else return 'Elegí quién paga';
  return null;
}

export const egresoParams = b => [
  b.fecha || new Date().toISOString().slice(0, 10),
  b.categoria,
  String(b.descripcion || '').trim() || null,
  num(b.monto),
  b.origen,
  b.origen === 'club'  ? b.cuenta : null,
  b.origen === 'socio' ? b.socio  : null,
  b.categoria === 'empleados' ? b.empleado : null,
  num(b.monto_usd),
];

export const INSERT_EGRESO = `INSERT INTO egresos (fecha, categoria, descripcion, monto, origen, cuenta, socio, empleado, monto_usd)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`;

async function cargarDatos() {
  const [egresos, reintegros] = await Promise.all([
    query('SELECT * FROM egresos ORDER BY fecha DESC, created_at DESC'),
    query('SELECT * FROM reintegros ORDER BY fecha DESC, created_at DESC'),
  ]);
  const e = egresos.rows.map(r => ({ ...r, monto: Number(r.monto), monto_usd: Number(r.monto_usd) }));
  const r = reintegros.rows.map(x => ({ ...x, monto: Number(x.monto), monto_usd: Number(x.monto_usd) }));

  const sum    = arr => arr.reduce((s, x) => s + x.monto, 0);
  const sumUsd = arr => arr.reduce((s, x) => s + x.monto_usd, 0);

  const por_socio = SOCIOS.map(socio => {
    const eS = e.filter(x => x.origen === 'socio' && x.socio === socio);
    const rS = r.filter(x => x.socio === socio);
    const puesto      = sum(eS),    reintegrado     = sum(rS);
    const puesto_usd  = sumUsd(eS), reintegrado_usd = sumUsd(rS);
    return {
      socio, puesto, reintegrado, pendiente: puesto - reintegrado,
      puesto_usd, reintegrado_usd, pendiente_usd: puesto_usd - reintegrado_usd,
    };
  });

  // Plata del club que salió: egresos pagados por el club + reintegros a socios
  const por_cuenta = CUENTAS.map(cuenta => {
    const eC = e.filter(x => x.origen === 'club' && x.cuenta === cuenta);
    const rC = r.filter(x => x.cuenta === cuenta);
    return {
      cuenta,
      egresos: sum(eC), reintegros: sum(rC), total: sum(eC) + sum(rC),
      egresos_usd: sumUsd(eC), reintegros_usd: sumUsd(rC), total_usd: sumUsd(eC) + sumUsd(rC),
    };
  });

  const por_categoria = CATEGORIAS
    .map(categoria => {
      const eC = e.filter(x => x.categoria === categoria);
      return { categoria, total: sum(eC), total_usd: sumUsd(eC) };
    })
    .filter(c => c.total > 0 || c.total_usd > 0);

  const por_empleado = EMPLEADOS
    .map(empleado => {
      const eE = e.filter(x => x.categoria === 'empleados' && x.empleado === empleado);
      return { empleado, total: sum(eE), total_usd: sumUsd(eE) };
    })
    .filter(x => x.total > 0 || x.total_usd > 0);

  return {
    egresos: e,
    reintegros: r,
    total_egresos: sum(e),
    total_pendiente: por_socio.reduce((s, p) => s + p.pendiente, 0),
    total_egresos_usd: sumUsd(e),
    total_pendiente_usd: por_socio.reduce((s, p) => s + p.pendiente_usd, 0),
    por_socio,
    por_cuenta,
    por_categoria,
    por_empleado,
  };
}

export async function getResumen(_req, res, next) {
  try { res.json(await cargarDatos()); } catch (err) { next(err); }
}

export async function createEgreso(req, res, next) {
  const error = validarEgreso(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const { rows: [g] } = await query(
      INSERT_EGRESO, egresoParams(req.body));
    res.status(201).json(g);
  } catch (err) { next(err); }
}

export async function updateEgreso(req, res, next) {
  const error = validarEgreso(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const { rows: [g] } = await query(
      `UPDATE egresos SET fecha=$1, categoria=$2, descripcion=$3, monto=$4, origen=$5, cuenta=$6, socio=$7, empleado=$8, monto_usd=$9
       WHERE id=$10 RETURNING *`, [...egresoParams(req.body), req.params.id]);
    if (!g) return res.status(404).json({ error: 'No encontrado' });
    res.json(g);
  } catch (err) { next(err); }
}

export async function deleteEgreso(req, res, next) {
  try {
    const { rowCount } = await query('DELETE FROM egresos WHERE id=$1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'No encontrado' });
    res.status(204).end();
  } catch (err) { next(err); }
}

export async function createReintegro(req, res, next) {
  const { fecha, socio, cuenta, monto, monto_usd, descripcion } = req.body;
  if (!SOCIOS.includes(socio))   return res.status(400).json({ error: 'Socio inválido' });
  if (!CUENTAS.includes(cuenta)) return res.status(400).json({ error: 'Elegí de qué cuenta del club sale' });
  if (!montosValidos(req.body))  return res.status(400).json({ error: 'Ingresá un monto en pesos o en dólares' });
  try {
    const { rows: [r] } = await query(
      `INSERT INTO reintegros (fecha, socio, cuenta, monto, monto_usd, descripcion)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [fecha || new Date().toISOString().slice(0, 10), socio, cuenta, num(monto), num(monto_usd), String(descripcion || '').trim() || null]);
    res.status(201).json(r);
  } catch (err) { next(err); }
}

export async function deleteReintegro(req, res, next) {
  try {
    const { rowCount } = await query('DELETE FROM reintegros WHERE id=$1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'No encontrado' });
    res.status(204).end();
  } catch (err) { next(err); }
}

export async function exportar(_req, res, next) {
  try {
    const d = await cargarDatos();
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const f = x => x ? new Date(x).toISOString().slice(0, 10) : '';
    let csv = 'SALDO POR SOCIO\nSocio,Puesto $,Reintegrado $,Pendiente $,Puesto USD,Reintegrado USD,Pendiente USD\n';
    csv += d.por_socio.map(p => [p.socio, p.puesto, p.reintegrado, p.pendiente, p.puesto_usd, p.reintegrado_usd, p.pendiente_usd].join(',')).join('\n');
    csv += '\n\nSALIDAS POR CUENTA DEL CLUB\nCuenta,Egresos $,Reintegros $,Total $,Egresos USD,Reintegros USD,Total USD\n';
    csv += d.por_cuenta.map(c => [c.cuenta, c.egresos, c.reintegros, c.total, c.egresos_usd, c.reintegros_usd, c.total_usd].join(',')).join('\n');
    csv += '\n\nEGRESOS\nFecha,Categoria,Empleado,Descripcion,Monto $,Monto USD,Paga\n';
    csv += d.egresos.map(g => [f(g.fecha), esc(g.categoria), esc(g.empleado), esc(g.descripcion), g.monto, g.monto_usd,
      esc(g.origen === 'club' ? `Club - ${g.cuenta}` : g.socio)].join(',')).join('\n');
    csv += '\n\nREINTEGROS A SOCIOS\nFecha,Socio,Cuenta club,Monto $,Monto USD,Descripcion\n';
    csv += d.reintegros.map(r => [f(r.fecha), esc(r.socio), esc(r.cuenta), r.monto, r.monto_usd, esc(r.descripcion)].join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="yungas-egresos.csv"');
    res.send('﻿' + csv);
  } catch (err) { next(err); }
}
