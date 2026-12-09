import { query } from '../utils/db.js';
import { configurado, sincronizarCaja } from '../services/atcCaja.js';
import { categoriaCaja } from './planillaController.js';

const r0 = v => Math.round((Number(v) || 0) * 100) / 100 || 0;
const EFECTIVO_DESDE = process.env.EFECTIVO_DESDE || '2026-12-09';   // desde cuándo se cuenta el efectivo fuera de caja

// GET /api/egresos/caja-diaria?mes=YYYY-MM
// Días del mes con la caja de ATC y los egresos de fuera de caja (sección Egresos) de ese día.
export async function getCajaDiaria(req, res, next) {
  const mes = /^\d{4}-\d{2}$/.test(req.query.mes || '') ? req.query.mes : new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
  const desde = `${mes}-01`;
  try {
    const [caja, fuera] = await Promise.all([
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen, actualizado
             FROM caja_diaria
             WHERE fecha >= $1::date AND fecha < ($1::date + INTERVAL '1 month') ORDER BY fecha DESC`, [desde]),
      query(`SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, categoria, empleado, descripcion,
                    monto::float AS monto, monto_usd::float AS monto_usd, origen, cuenta, socio
             FROM egresos
             WHERE fecha >= $1::date AND fecha < ($1::date + INTERVAL '1 month') ORDER BY fecha DESC, created_at`, [desde]),
    ]);

    const porFecha = {};
    for (const c of caja.rows) porFecha[c.fecha] = { fecha: c.fecha, caja: c.resumen, fuera_caja: [] };
    for (const e of fuera.rows) {
      // Mismo criterio que la planilla: los aportes de socios no son gasto del club
      const no_es_gasto = categoriaCaja(e).startsWith('Aporte de socio');
      (porFecha[e.fecha] ??= { fecha: e.fecha, caja: null, fuera_caja: [] }).fuera_caja.push({ ...e, no_es_gasto });
    }

    const dias = Object.values(porFecha).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(d => {
      const gastos = d.fuera_caja.filter(e => !e.no_es_gasto);
      const fuera_total = r0(gastos.reduce((s, e) => s + e.monto, 0));
      const fuera_total_usd = r0(gastos.reduce((s, e) => s + e.monto_usd, 0));
      const cobrado = d.caja?.ingresos.total ?? 0;
      const egresos_caja = d.caja?.egresos.total ?? 0;
      return { ...d, fuera_total, fuera_total_usd, resultado_total: r0(cobrado - egresos_caja - fuera_total) };
    });

    const sum = f => r0(dias.reduce((s, d) => s + (f(d) || 0), 0));
    const totales = {
      cobrado:       sum(d => d.caja?.ingresos.total),
      efectivo:      sum(d => d.caja?.ingresos.efectivo),
      transferencia: sum(d => d.caja?.ingresos.transferencia),
      mp:            sum(d => d.caja?.ingresos.mp),
      cheque:        sum(d => d.caja?.ingresos.cheque),
      egresos_caja:  sum(d => d.caja?.egresos.total),
      retiros:       sum(d => d.caja?.retiros),
      fuera_caja:    sum(d => d.fuera_total),
      fuera_caja_usd: sum(d => d.fuera_total_usd),
      diferencias_caja: sum(d => d.caja?.diferencias_caja),
      // Lo vendido (reporte Ventas y Compras de ATC)
      canchas:    sum(d => d.caja?.vendido?.canchas),
      cantina:    sum(d => d.caja?.vendido?.cantina),
      accesorios: sum(d => d.caja?.vendido?.accesorios),
      clases:     sum(d => d.caja?.vendido?.clases),
      horas:      sum(d => d.caja?.vendido?.horas),
      turnos:     sum(d => d.caja?.vendido?.turnos),
    };
    totales.resultado = r0(totales.cobrado - totales.egresos_caja - totales.fuera_caja);

    // Alquiler del mes: lo de la caja de ATC que dice cheque / alquiler / Néstor, más los egresos de
    // fuera de caja con concepto alquiler (incluye el alquiler marcado como pagado en "Gastos del mes")
    const alquiler = [];
    for (const d of dias) {
      for (const e of d.caja?.egresos_detalle || []) {
        if (e.cat === 'alquiler') alquiler.push({ fecha: d.fecha, hora: e.hora, detalle: [e.concepto, e.comentario].filter(Boolean).join(' · '), monto: r0(-e.monto), monto_usd: 0, de: 'Caja ATC' });
      }
      for (const e of d.fuera_caja) {
        if (e.categoria === 'alquiler' && !e.no_es_gasto) {
          alquiler.push({ fecha: d.fecha, hora: '', detalle: e.descripcion || 'Alquiler', monto: e.monto, monto_usd: e.monto_usd,
            de: e.origen === 'club' ? `Club (${e.cuenta})` : e.socio });
        }
      }
    }
    alquiler.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    totales.alquiler = r0(alquiler.reduce((s, x) => s + x.monto, 0));
    totales.alquiler_usd = r0(alquiler.reduce((s, x) => s + x.monto_usd, 0));
    const conCaja = dias.filter(d => d.caja && !d.caja.en_curso);
    totales.promedio_diario = conCaja.length ? r0(conCaja.reduce((s, d) => s + d.caja.ingresos.total, 0) / conCaja.length) : 0;

    const actualizado = caja.rows.reduce((m, c) => (!m || c.actualizado > m ? c.actualizado : m), null);
    const actual = await plataActual();
    res.json({ mes, configurado: configurado(), actualizado, totales, alquiler, dias, actual });
  } catch (err) { next(err); }
}

// Plata del club hoy:
// - en_caja: efectivo que debería haber en la caja de ATC según el último turno (si está
//   abierto, lo que calcula ATC: inicial + ingresos − egresos − retiros; si cerró, lo contado).
// - fuera_caja: efectivo retirado de la caja de ATC (no es gasto, queda como plata del club)
//   menos lo que se pagó en efectivo desde Egresos (egresos del club y pagos a socios), desde EFECTIVO_DESDE.
async function plataActual() {
  const [ult, ret, sal, det, mp] = await Promise.all([
    query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen->'arqueos' AS arqueos
           FROM caja_diaria WHERE jsonb_array_length(COALESCE(resumen->'arqueos', '[]'::jsonb)) > 0
           ORDER BY fecha DESC LIMIT 1`),
    query(`SELECT COALESCE(SUM((resumen->>'retiros')::numeric), 0)::float AS total FROM caja_diaria WHERE fecha >= $1`, [EFECTIVO_DESDE]),
    query(`SELECT
             (SELECT COALESCE(SUM(monto), 0) FROM egresos
               WHERE origen = 'club' AND cuenta = 'efectivo' AND fecha >= $1)::float AS egresos,
             (SELECT COALESCE(SUM(monto), 0) FROM reintegros
               WHERE cuenta = 'efectivo' AND fecha >= $1)::float AS reintegros`, [EFECTIVO_DESDE]),
    query(`SELECT * FROM (
             SELECT to_char(c.fecha, 'YYYY-MM-DD') AS fecha, 'retiro' AS tipo,
                    trim(concat_ws(' ', e->>'concepto', NULLIF('(' || (e->>'comentario') || ')', '()'))) AS descripcion,
                    -(e->>'monto')::float AS monto, e->>'hora' AS hora
             FROM caja_diaria c, jsonb_array_elements(COALESCE(c.resumen->'egresos_detalle', '[]'::jsonb)) e
             WHERE e->>'cat' = 'retiros' AND c.fecha >= $1
             UNION ALL
             SELECT to_char(fecha, 'YYYY-MM-DD'), 'egreso',
                    initcap(categoria) || COALESCE(' · ' || empleado, '') || COALESCE(' · ' || descripcion, ''),
                    -monto::float, to_char(created_at, 'HH24:MI')
             FROM egresos WHERE origen = 'club' AND cuenta = 'efectivo' AND fecha >= $1 AND monto > 0
             UNION ALL
             SELECT to_char(fecha, 'YYYY-MM-DD'), 'reintegro',
                    'Pago a ' || socio || COALESCE(' · ' || descripcion, ''),
                    -monto::float, to_char(created_at, 'HH24:MI')
             FROM reintegros WHERE cuenta = 'efectivo' AND fecha >= $1 AND monto > 0
           ) x ORDER BY fecha DESC, hora DESC`, [EFECTIVO_DESDE]),
    // MP según ATC: cobros con medio MP o transferencia (en Yungas las transferencias entran a MP)
    // menos lo pagado desde la cuenta MP en Egresos (egresos del club y pagos a socios)
    query(`SELECT
             (SELECT COALESCE(SUM((resumen->'ingresos'->>'mp')::numeric + (resumen->'ingresos'->>'transferencia')::numeric), 0)
                FROM caja_diaria WHERE fecha >= $1)::float AS cobrado,
             (SELECT COALESCE(SUM(monto), 0) FROM egresos
               WHERE origen = 'club' AND cuenta = 'mp' AND fecha >= $1)::float AS egresos,
             (SELECT COALESCE(SUM(monto), 0) FROM reintegros
               WHERE cuenta = 'mp' AND fecha >= $1)::float AS reintegros`, [EFECTIVO_DESDE]),
  ]);
  let en_caja = null;
  const u = ult.rows[0];
  if (u) {
    const a = [...u.arqueos].sort((x, y) => (x.apertura || '').localeCompare(y.apertura || '')).pop();
    const abierto = !a.cierre || a.contado == null;
    en_caja = {
      monto: r0(abierto ? a.inicial + a.ingresos - a.egresos - a.retiros : a.contado),
      abierto, fecha: u.fecha, turno: a.turno, responsable: a.responsable,
      hora: abierto ? a.apertura : a.cierre,
    };
  }
  const retiros = r0(ret.rows[0].total);
  const { egresos, reintegros } = sal.rows[0];
  const m = mp.rows[0];
  return {
    en_caja,
    mp: { cobrado: r0(m.cobrado), pagado: r0(m.egresos + m.reintegros), saldo: r0(m.cobrado - m.egresos - m.reintegros), desde: EFECTIVO_DESDE },
    fuera_caja: { retiros, egresos: r0(egresos), reintegros: r0(reintegros), saldo: r0(retiros - egresos - reintegros), desde: EFECTIVO_DESDE,
      movimientos: det.rows.map(m => ({ ...m, monto: r0(m.monto) })) },
  };
}

// POST /api/egresos/caja-diaria/actualizar: trae de ATC ahora (no espera a la próxima hora)
export async function actualizarCajaDiaria(req, res, next) {
  try {
    const r = await sincronizarCaja();
    if (!r.ok) return res.status(503).json({ error: r.motivo });
    res.json(r);
  } catch (err) { next(err); }
}
