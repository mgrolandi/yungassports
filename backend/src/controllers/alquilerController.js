import { query } from '../utils/db.js';
import { DIA_ALQUILER, PALABRAS_JUNTA_ALQUILER, PALABRAS_PAGO_ALQUILER } from '../config.js';

// Ciclos del alquiler: del día DIA_ALQUILER de un mes al día anterior al DIA_ALQUILER del mes siguiente.
// En cada ciclo se suma lo que se fue juntando (movimientos de caja que dicen "cheque", sean ingresos o
// egresos de la caja de ATC) y lo que se pagó (los que dicen "Néstor", más los egresos de fuera de caja
// con concepto alquiler).

const CICLOS_HISTORIA = 6;
const r0 = v => Math.round((Number(v) || 0) * 100) / 100 || 0;
const pad = n => String(n).padStart(2, '0');
const LETRA = 'a-z0-9áéíóúüñ';
const palabra = (txt, claves) => claves.some(k => new RegExp(`(^|[^${LETRA}])${k}([^${LETRA}]|$)`).test(txt));

// Fecha del DIA_ALQUILER del mes (y, m) corrido n meses
function diaDeCorte(y, m, n = 0) {
  const d = new Date(Date.UTC(y, m - 1 + n, DIA_ALQUILER));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// Inicio del ciclo en el que cae la fecha (YYYY-MM-DD)
function inicioCiclo(fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  return d >= DIA_ALQUILER ? diaDeCorte(y, m) : diaDeCorte(y, m, -1);
}
const finCiclo = inicio => { const [y, m] = inicio.split('-').map(Number); return diaDeCorte(y, m, 1); };

// Un pago de alquiler hecho hasta 10 días después del día de pago es el alquiler de ese mes
// (el del ciclo que termina ese día); si es más tarde, ya es del mes siguiente.
const TOLERANCIA_PAGO = 10;
function inicioCicloPago(fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  return d <= DIA_ALQUILER + TOLERANCIA_PAGO ? diaDeCorte(y, m, -1) : diaDeCorte(y, m);
}

// GET /api/egresos/alquiler: ciclo actual y los anteriores
export async function getAlquiler(_req, res, next) {
  try {
    const hoy = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const actual = inicioCiclo(hoy);
    const [ya, ma] = actual.split('-').map(Number);
    const desde = diaDeCorte(ya, ma, -CICLOS_HISTORIA);

    const [caja, fuera] = await Promise.all([
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen->'egresos_detalle' AS egresos,
                    resumen->'ingresos_detalle' AS ingresos
             FROM caja_diaria WHERE fecha >= $1::date ORDER BY fecha`, [desde]),
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, descripcion, monto::float AS monto, monto_usd::float AS monto_usd,
                    origen, cuenta, socio
             FROM egresos WHERE categoria = 'alquiler' AND fecha >= $1::date ORDER BY fecha`, [desde]),
    ]);

    const ciclos = {};
    const ciclo = (fecha, esPago = false) => {
      const ini = esPago ? inicioCicloPago(fecha) : inicioCiclo(fecha);
      return (ciclos[ini] ??= { inicio: ini, fin: finCiclo(ini), juntado: 0, pagado: 0, pagado_usd: 0, juntas: [], pagos: [] });
    };

    for (const d of caja.rows) {
      // Ingresos de caja cobrados con medio de pago "Cheque" en ATC: entran directo a la cuenta del
      // locador y van para el alquiler. También los que dicen "cheque" en el concepto o comentario.
      for (const e of d.ingresos || []) {
        const txt = `${e.concepto} ${e.comentario || ''}`.toLowerCase();
        const esCheque = e.medio === 'cheque' || (palabra(txt, PALABRAS_JUNTA_ALQUILER) && !palabra(txt, PALABRAS_PAGO_ALQUILER));
        if (!esCheque || !(e.monto > 0)) continue;
        const c = ciclo(d.fecha);
        c.juntas.push({ fecha: d.fecha, hora: e.hora, detalle: [e.concepto, e.comentario].filter(Boolean).join(' · '), monto: r0(e.monto),
          de: 'Ingreso caja ATC', medio: e.medio || '', usuario: e.usuario || '' });
        c.juntado = r0(c.juntado + e.monto);
      }
      for (const e of d.egresos || []) {
        if (e.cat !== 'alquiler') continue;
        const txt = `${e.concepto} ${e.comentario || ''}`.toLowerCase();
        const mov = { fecha: d.fecha, hora: e.hora, detalle: [e.concepto, e.comentario].filter(Boolean).join(' · '), monto: r0(-e.monto),
          de: 'Egreso caja ATC', medio: e.medio || '', usuario: e.usuario || '' };
        if (palabra(txt, PALABRAS_JUNTA_ALQUILER) && !palabra(txt, PALABRAS_PAGO_ALQUILER)) {
          const c = ciclo(d.fecha); c.juntas.push(mov); c.juntado = r0(c.juntado + mov.monto);
        } else {
          const c = ciclo(d.fecha, true); c.pagos.push(mov); c.pagado = r0(c.pagado + mov.monto);
        }
      }
    }
    for (const e of fuera.rows) {
      const c = ciclo(e.fecha, true);
      c.pagos.push({ fecha: e.fecha, hora: '', detalle: e.descripcion || 'Alquiler', monto: e.monto, monto_usd: e.monto_usd,
        de: e.origen === 'club' ? `Club (${e.cuenta})` : e.socio });
      c.pagado = r0(c.pagado + e.monto); c.pagado_usd = r0(c.pagado_usd + e.monto_usd);
    }

    for (const c of Object.values(ciclos)) c.juntas.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    const lista = Object.values(ciclos).sort((a, b) => b.inicio.localeCompare(a.inicio));
    const actualC = ciclos[actual] || { inicio: actual, fin: finCiclo(actual), juntado: 0, pagado: 0, pagado_usd: 0, juntas: [], pagos: [] };
    // Referencia: el último alquiler pagado (ciclo anterior con pagos)
    const ultimoPago = lista.find(c => c.inicio < actual && c.pagado > 0)?.pagado || 0;

    res.json({ dia: DIA_ALQUILER, hoy, actual: actualC, ultimo_alquiler: ultimoPago,
      anteriores: lista.filter(c => c.inicio < actual) });
  } catch (err) { next(err); }
}

// GET /api/egresos/alquiler/periodo?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
// Período cargado a mano: los ingresos de caja anotados como cheque (medio de pago Cheque o que dicen
// "cheque") entre esas fechas, con el total.
export async function getAlquilerPeriodo(req, res, next) {
  const esFecha = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const { desde, hasta } = req.query;
  if (!esFecha(desde) || !esFecha(hasta) || desde > hasta) return res.status(400).json({ error: 'Poné fecha desde y hasta' });
  try {
    const { rows } = await query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen->'ingresos_detalle' AS ingresos
             FROM caja_diaria WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha`, [desde, hasta]);
    const p = { desde, hasta, total: 0, cheques: [] };
    for (const d of rows) {
      for (const e of d.ingresos || []) {
        const txt = `${e.concepto} ${e.comentario || ''}`.toLowerCase();
        const esCheque = e.medio === 'cheque' || (palabra(txt, PALABRAS_JUNTA_ALQUILER) && !palabra(txt, PALABRAS_PAGO_ALQUILER));
        if (!esCheque || !(e.monto > 0)) continue;
        p.cheques.push({ fecha: d.fecha, hora: e.hora, detalle: [e.concepto, e.comentario].filter(Boolean).join(' · '), monto: r0(e.monto),
          medio: e.medio || '', usuario: e.usuario || '' });
        p.total = r0(p.total + e.monto);
      }
    }
    p.cheques.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    res.json(p);
  } catch (err) { next(err); }
}
