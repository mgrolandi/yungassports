import { query } from '../utils/db.js';
import { configurado, sincronizarCaja } from '../services/atcCaja.js';
import { categoriaCaja } from './planillaController.js';

const r0 = v => Math.round((Number(v) || 0) * 100) / 100 || 0;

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
    res.json({ mes, configurado: configurado(), actualizado, totales, alquiler, dias });
  } catch (err) { next(err); }
}

// POST /api/egresos/caja-diaria/actualizar: trae de ATC ahora (no espera a la próxima hora)
export async function actualizarCajaDiaria(req, res, next) {
  try {
    const r = await sincronizarCaja();
    if (!r.ok) return res.status(503).json({ error: r.motivo });
    res.json(r);
  } catch (err) { next(err); }
}
