import crypto from 'crypto';
import { query } from '../utils/db.js';
import { EMPLEADOS } from '../config.js';

// Exporta los egresos para una planilla de Google (solapa "Egresos fuera de caja"), que los pide
// con un Apps Script mandando el token de la variable PLANILLA_TOKEN. Sin esa variable, el endpoint no existe.

// Categoría de la app -> categoría de los egresos de la caja.
// En "otros" se mira la descripción: los aportes de socios no son gasto; "sueldo"/"adelanto" o un empleado son sueldos.
const nombresEmpleados = EMPLEADOS.filter(e => e !== 'Otro').map(e => e.toLowerCase());
const EMPLEADOS_RX = new RegExp(`\\b(${['sueldo', 'adelanto', ...nombresEmpleados].join('|')})\\b`, 'i');
export function categoriaCaja(e) {
  if (e.categoria === 'empleados') return 'Adelantos de sueldo';
  if (e.categoria === 'compras') return 'Mercadería';
  const d = String(e.descripcion || '');
  if (/\b(aporte|deja)\b/i.test(d)) return 'Aporte de socio (no es gasto)';
  if (/\bretiro\b/i.test(d)) return 'Retiro de socios';
  if (EMPLEADOS_RX.test(d)) return 'Adelantos de sueldo';
  return 'Gastos operativos';
}
const CUENTA = { efectivo: 'Efectivo', mp: 'Mercado Pago', uala: 'Ualá' };

export const COLUMNAS = ['Fecha', 'Tipo', 'Categoría', 'Categoría caja', 'Empleado', 'Descripción',
  'Monto $', 'Monto USD', 'Paga', 'Id'];

function tokenValido(req) {
  const esperado = process.env.PLANILLA_TOKEN || '';
  const recibido = String(req.get('x-planilla-token') || req.query.token || '');
  if (esperado.length < 16 || recibido.length !== esperado.length) return false;
  return crypto.timingSafeEqual(Buffer.from(recibido), Buffer.from(esperado));
}

export async function exportarPlanilla(req, res, next) {
  if (!process.env.PLANILLA_TOKEN) return res.status(404).json({ error: 'No encontrado' });
  if (!tokenValido(req)) return res.status(401).json({ error: 'Token inválido' });
  try {
    const [egresos, reintegros] = await Promise.all([
      query(`SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, categoria, empleado, descripcion,
                    monto::float AS monto, monto_usd::float AS monto_usd, origen, cuenta, socio
             FROM egresos ORDER BY fecha, created_at`),
      query(`SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, socio, cuenta, descripcion,
                    monto::float AS monto, monto_usd::float AS monto_usd
             FROM reintegros ORDER BY fecha, created_at`),
    ]);
    const filas = [
      ...egresos.rows.map(e => [
        e.fecha, 'Egreso', e.categoria, categoriaCaja(e), e.empleado || '', e.descripcion || '',
        e.monto, e.monto_usd,
        e.origen === 'club' ? `Club - ${CUENTA[e.cuenta] || e.cuenta}` : `Socio - ${e.socio}`, e.id,
      ]),
      // Reintegros: el club le devuelve a un socio lo que puso. No es un gasto nuevo.
      ...reintegros.rows.map(r => [
        r.fecha, 'Reintegro a socio', 'reintegro', 'No es gasto (devolución a socio)', '',
        [r.socio, r.descripcion].filter(Boolean).join(' – '), r.monto, r.monto_usd,
        `Club - ${CUENTA[r.cuenta] || r.cuenta}`, r.id,
      ]),
    ].sort((a, b) => a[0].localeCompare(b[0]));
    res.json({ columnas: COLUMNAS, filas, generado: new Date().toISOString() });
  } catch (err) { next(err); }
}
