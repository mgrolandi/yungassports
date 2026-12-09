import { query } from '../utils/db.js';

import { SOCIOS, NOMBRES_EMPLEADOS, PALABRAS_ALQUILER, SOCIOS_CIERRE_CAJA } from '../config.js';

// Caja diaria de Yungas Sports a partir de ATC (atcsports.io).
// Cada hora trae los movimientos de caja, lo vendido y los arqueos de ATC, arma el resumen de cada día
// y lo guarda en caja_diaria. Mismas reglas que la caja diaria de La Solano (app FINANZAS).
// Necesita ATC_EMAIL, ATC_CLAVE y ATC_CLUB_ID; sin ellas no hace nada.

const API = 'https://atcsports.io/api/v3';
const CLUB_ID = process.env.ATC_CLUB_ID;
const TZ = 'America/Argentina/Buenos_Aires';
const CORTE_HORA = 5;                        // el día va de 05:00 a 05:00 (hora Argentina, UTC-3)
const OFFSET_MS = (3 + CORTE_HORA) * 3600e3; // UTC -> día operativo
export const PRIMER_DIA = process.env.ATC_DESDE || '2026-11-01';   // primer día a traer de ATC
const DIAS_A_REFRESCAR = 3;                  // en cada pasada se recalculan los últimos días
const CADA_MS = 60 * 60e3;
const VERSION = 7;                           // subir cuando cambia el cálculo: fuerza a recalcular todos los días

const SUELDO = ['sueldo', 'adelanto'];
const RETIRO = ['retiro', 'socio'];          // se mira antes que SUELDO
const NOMBRES_SOCIOS = SOCIOS.map(s => s.toLowerCase());
const MERCADERIA = ['bebida', 'papas', 'mercader', 'reposic', 'snack', 'proveedor', 'discomef', 'coca', 'hielo'];
const ARQUEO = ['error', 'errror', 'eror', 'sobra', 'vuelto', 'de mas', 'de más', 'mal cargad'];
const MEDIOS = { cash: 'efectivo', transfer: 'transferencia', mercado_pago: 'mp', debit: 'transferencia',
  credit: 'transferencia', check: 'cheque', current_account: 'cuenta_corriente' };

export const configurado = () => Boolean(process.env.ATC_EMAIL && process.env.ATC_CLAVE && process.env.ATC_CLUB_ID);

export const diaOperativo = iso => new Date(Date.parse(iso) - OFFSET_MS).toISOString().slice(0, 10);
export const sumarDias = (dia, n) => {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const desdeUtc = dia => `${dia}T08:00:00.000Z`;    // 05:00 hora Argentina
const horaAR = iso => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(11, 16);
const hoyAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const pesos = v => Math.round(Number(v) || 0) / 100;  // ATC manda centavos
const tiene = (txt, claves) => claves.some(k => txt.includes(k));
// Como palabra completa: "ale" no tiene que encontrarse dentro de "tales" o "alejandro"
const LETRA = 'a-z0-9áéíóúüñ';
const palabra = (txt, claves) => claves.some(k => new RegExp(`(^|[^${LETRA}])${k}([^${LETRA}]|$)`).test(txt));
const low = s => String(s || '').toLowerCase().normalize('NFC');

async function login() {
  const r = await fetch(`${API}/auth/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grant_type: 'password', username: process.env.ATC_EMAIL,
      password: process.env.ATC_CLAVE, client_id: 'atc-backoffice' }),
  });
  if (!r.ok) throw new Error(`ATC rechazó el ingreso (${r.status})`);
  const d = await r.json();
  const token = d.access_token || d.token || d.data?.access_token;
  if (!token) throw new Error('ATC respondió al ingreso sin token');
  return token;
}

async function get(token, ruta, params) {
  const qs = new URLSearchParams({ sportclub_id: CLUB_ID, ...params });
  const r = await fetch(`${API}/${ruta}?${qs}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`ATC ${ruta} respondió ${r.status}`);
  return r.json();
}

async function traerMovimientos(token, desde, hasta) {
  const todos = [];
  for (let offset = 0; ; offset += 500) {
    const d = await get(token, 'stock/cash-report', {
      q: '', from: desdeUtc(desde), to: desdeUtc(sumarDias(hasta, 1)), timezone: TZ, limit: 500, offset,
    });
    todos.push(...d.cash_movements);
    if (!d.cash_movements.length || todos.length >= d.total) return todos;
  }
}

async function traerVentas(token, desde, hasta) {
  const todos = [];
  for (let offset = 0; ; offset += 500) {
    const d = await get(token, 'stock/business-report', {
      q: '', from: desdeUtc(desde), to: desdeUtc(sumarDias(hasta, 1)), timezone: TZ, limit: 500, offset,
    });
    todos.push(...d.business_movements);
    if (!d.business_movements.length || todos.length >= d.total) return todos;
  }
}

async function traerArqueos(token, desde) {
  const todos = [];
  for (let offset = 0; offset < 5000; offset += 50) {
    const d = await get(token, 'stock/cash-reconciliations', { limit: 50, offset });
    const lote = d.reconciliations || [];
    todos.push(...lote);
    if (!lote.length || lote.some(a => diaOperativo(a.opened_at) < desde) || todos.length >= d.total) break;
  }
  return todos.filter(a => diaOperativo(a.opened_at) >= desde);
}

// Clasifica un movimiento de caja igual que atc.py (leer_caja).
export function clasificar(m) {
  const monto = pesos(m.value);
  const concepto = String(m.concept || '').trim();
  const comentario = String(m.comment || '').trim();
  const c = low(concepto), d = low(`${concepto} ${comentario}`);
  const medio = MEDIOS[m.payment_method] || m.payment_method || 'efectivo';
  let tipo, cat;
  if (c.startsWith('devoluci')) { tipo = 'ingreso'; cat = 'senas'; }
  else if (monto >= 0) {
    tipo = 'ingreso';
    if (c.startsWith('seña') || c.startsWith('sena')) cat = 'senas';
    else if (c.startsWith('turno')) cat = 'turnos';
    else if (['ventas', 'pago buffet'].includes(c) || c.includes('buffet') || c.includes('venta')) cat = 'cantina';
    else if (c.includes('clase')) cat = 'clases';
    else if (d.includes('caja inicial') || d.includes('apertura') || d.trim() === 'todo') { tipo = 'ajuste'; cat = 'carga_inicial'; }
    else cat = 'ajuste';                     // ingreso manual: diferencia de arqueo, no se cuenta como cobrado
  } else {
    tipo = 'egreso';
    if (palabra(d, PALABRAS_ALQUILER)) cat = 'alquiler';
    else if (tiene(d, RETIRO) || palabra(d, NOMBRES_SOCIOS)) cat = 'retiros';
    else if (tiene(d, SUELDO) || palabra(d, NOMBRES_EMPLEADOS)) cat = 'sueldos';
    else if (tiene(d, MERCADERIA)) cat = 'mercaderia';
    else if (tiene(d, ARQUEO)) cat = 'ajuste';
    else cat = 'gastos';
  }
  return { id: m.id, dia: diaOperativo(m.movement_datetime), hora: horaAR(m.movement_datetime), concepto, comentario,
    jugador: m.created_by?.player || '', usuario: m.created_by?.user || '', medio, monto, tipo, cat };
}

// ── Lo vendido (reporte Ventas y Compras), igual que atc.py (leer_ventas) ──
const ACCESORIOS = ['pelota', 'grip', 'paleta', 'muñequera', 'munequera', 'overgrip', 'tubo'];
const TARIFA = { 'Pádel': [30000, 40000], 'Pickleball': [25000, 35000], 'Golf': [40000, 40000] };  // por hora: antes / desde las 18

export function deporte(cancha) {
  const c = low(cancha);
  if (c.includes('golf') || c.includes('simulador')) return 'Golf';
  if (c.includes('pick')) return 'Pickleball';
  if (c.includes('padel') || c.includes('pádel')) return 'Pádel';
  return cancha || 'Sin cancha';
}
const nombreCancha = c => String(c || '').replace('Cancha ', '').replace('Pickelball', 'Pickleball');

// Horas de un turno a partir del precio y la tarifa de cada franja (no viene en ATC)
export function horasTurno(dep, hora, monto) {
  if (!TARIFA[dep] || monto <= 0 || !/^\d{1,2}:\d{2}/.test(hora || '')) return 0;
  const [hh, mm] = hora.split(':').map(Number);
  const t = hh + mm / 60;
  let acum = 0, h = 0;
  while (acum < monto - 1 && h < 8) { acum += TARIFA[dep][(t + h) < 18 ? 0 : 1] / 2; h += 0.5; }
  if (Math.abs(acum - monto) < 1) return h;
  return Math.round(monto / TARIFA[dep][t < 18 ? 0 : 1] * 2) / 2;
}

export function clasificarVenta(v) {
  const monto = pesos(v.total_amount);
  const det = v.business_details || {};
  const k = low(v.concept);
  let cat;
  if (v.movement_type === 'sportclub_purchase') cat = 'compra';       // reposición de stock: no es venta
  else if (v.movement_type === 'booking' || k === 'turno') cat = 'turno';
  else if (v.movement_type === 'booking_discount' || k.startsWith('descuento')) cat = 'descuento';
  else if (k.includes('clase')) cat = 'clases';
  else if (tiene(k, ACCESORIOS)) cat = 'accesorios';
  else cat = 'cantina';
  const cancha = det.court_name || '';
  const dep = deporte(cancha);
  return { dia: diaOperativo(v.created_at), cat, monto, concepto: v.concept, cantidad: v.quantity,
    cancha, deporte: dep, hora_turno: det.booking_hour || '', jugador: v.created_by?.player || '',
    horas: cat === 'turno' ? horasTurno(dep, det.booking_hour, monto) : 0 };
}

const r0 = v => Math.round(v * 100) / 100 || 0;   // || 0 evita el -0

export function resumirVentas(ventas) {
  const suma = f => r0(ventas.filter(f).reduce((s, x) => s + x.monto, 0));
  const T = ventas.filter(x => ['turno', 'descuento'].includes(x.cat) && x.cancha);   // descuentos van contra la cancha
  const porCancha = {};
  for (const x of T) {
    const c = (porCancha[nombreCancha(x.cancha)] ??= { cancha: nombreCancha(x.cancha), deporte: x.deporte, horas: 0, monto: 0, turnos: 0 });
    c.monto = r0(c.monto + x.monto);
    if (x.cat === 'turno') { c.horas += x.horas; c.turnos += 1; }
  }
  const items = {};
  for (const x of ventas.filter(v => ['cantina', 'accesorios'].includes(v.cat))) {
    const it = (items[`${x.cat}|${x.concepto}`] ??= { cat: x.cat, concepto: x.concepto, cantidad: 0, monto: 0 });
    it.cantidad += x.cantidad || 0; it.monto = r0(it.monto + x.monto);
  }
  return {
    canchas: r0(T.reduce((s, x) => s + x.monto, 0)),
    cantina: suma(x => x.cat === 'cantina'),
    accesorios: suma(x => x.cat === 'accesorios'),
    clases: suma(x => x.cat === 'clases'),
    descuentos: suma(x => x.cat === 'descuento'),
    compras_mercaderia: -suma(x => x.cat === 'compra') || 0,
    horas: ventas.filter(x => x.cat === 'turno').reduce((s, x) => s + x.horas, 0),
    turnos: ventas.filter(x => x.cat === 'turno').length,
    por_deporte: ['Pádel', 'Golf', 'Pickleball'].map(dep => ({ deporte: dep, monto: r0(T.filter(x => x.deporte === dep).reduce((s, x) => s + x.monto, 0)) }))
      .filter(d => d.monto !== 0),
    por_cancha: Object.values(porCancha).sort((a, b) => a.cancha.localeCompare(b.cancha)),
    productos: Object.values(items).filter(i => i.monto !== 0).sort((a, b) => b.monto - a.monto),
    // Compras de mercadería cargadas en ATC (reposición de stock), por producto
    compras: Object.values(ventas.filter(v => v.cat === 'compra').reduce((acc, x) => {
      const it = (acc[x.concepto] ??= { concepto: x.concepto, cantidad: 0, monto: 0 });
      it.cantidad += x.cantidad || 0; it.monto = r0(it.monto - x.monto);
      return acc;
    }, {})),
  };
}

export function resumirDia(movs, arqueos, ventas = []) {
  // Días sin arqueo (antes de que existieran los cierres de caja): lo que el socio de la caja
  // saca o pone es cierre/apertura, no ingreso, egreso ni retiro.
  if (!arqueos.length) {
    for (const x of movs) {
      if (x.tipo !== 'egreso' && !(x.tipo === 'ingreso' && x.cat === 'ajuste')) continue;
      if (palabra(low(`${x.concepto} ${x.comentario}`), SOCIOS_CIERRE_CAJA)) { x.tipo = 'caja'; x.cat = 'caja'; }
    }
  }
  // Correcciones "error": el ingreso manual con nota de error anula el egreso igual del mismo concepto
  for (const i of movs.filter(x => x.tipo === 'ingreso' && x.cat === 'ajuste' && x.monto > 0 && tiene(low(x.comentario), ARQUEO))) {
    const par = movs.find(e => e.tipo === 'egreso' && e.cat !== 'ajuste' && low(e.concepto) === low(i.concepto) && -e.monto === i.monto);
    if (par) par.cat = 'ajuste';
  }
  const suma = f => r0(movs.filter(f).reduce((s, x) => s + x.monto, 0));
  const cobrado = medio => suma(x => x.tipo === 'ingreso' && x.cat !== 'ajuste' && x.medio === medio);
  const egreso = cat => r0(-suma(x => x.tipo === 'egreso' && x.cat === cat));
  const ingresos = {
    efectivo: cobrado('efectivo'), transferencia: cobrado('transferencia'), mp: cobrado('mp'),
    // "Cheque": la plata entra directo a la cuenta del locador (va para el alquiler)
    cheque: cobrado('cheque'),
    cuenta_corriente: cobrado('cuenta_corriente'),
    turnos: suma(x => x.tipo === 'ingreso' && x.cat === 'turnos'),
    senas: suma(x => x.tipo === 'ingreso' && x.cat === 'senas'),
    cantina: suma(x => x.tipo === 'ingreso' && x.cat === 'cantina'),
    clases: suma(x => x.tipo === 'ingreso' && x.cat === 'clases'),
  };
  ingresos.total = r0(ingresos.efectivo + ingresos.transferencia + ingresos.mp + ingresos.cheque);
  const egresos = { alquiler: egreso('alquiler'), sueldos: egreso('sueldos'), gastos: egreso('gastos'), mercaderia: egreso('mercaderia') };
  egresos.total = r0(egresos.alquiler + egresos.sueldos + egresos.gastos + egresos.mercaderia);
  const retiros = egreso('retiros');

  const turnos = arqueos
    .slice().sort((a, b) => a.opened_at.localeCompare(b.opened_at))
    .map(a => {
      const ef = (a.totals || []).find(t => t.payment_method === 'cash') || {};
      return {
        codigo: a.code, responsable: a.responsible, turno: a.shift,
        apertura: horaAR(a.opened_at), cierre: a.closed_at ? horaAR(a.closed_at) : null,
        cierre_anterior: a.previous_reconciliation ? pesos(a.previous_reconciliation.cash_counted_amount) : null,
        inicial: pesos(a.cash_opening_balance), ingresos: pesos(ef.total_income), egresos: pesos(ef.total_expense),
        retiros: pesos(ef.total_withdrawal), teorico: pesos(a.cash_expected_amount),
        contado: a.cash_counted_amount == null ? null : pesos(a.cash_counted_amount),
        diferencia: a.cash_difference_amount == null ? null : pesos(a.cash_difference_amount),
        nota_apertura: a.opening_comment || null, nota_cierre: a.closing_comment || null,
      };
    });
  const cerrados = turnos.filter(t => t.cierre && t.contado != null);
  const ultimo = cerrados[cerrados.length - 1];

  return {
    ingresos, egresos, retiros,
    resultado: r0(ingresos.total - egresos.total),
    ajustes: suma(x => x.cat === 'ajuste'),
    variacion_efectivo: suma(x => x.medio === 'efectivo' && !['ajuste', 'caja'].includes(x.tipo)),
    cierres_sin_arqueo: movs.filter(x => x.tipo === 'caja')
      .map(({ hora, concepto, comentario, monto }) => ({ hora, concepto, comentario, monto })),
    cantidad_movimientos: movs.length,
    vendido: resumirVentas(ventas),
    ingresos_detalle: movs.filter(x => x.tipo !== 'egreso')
      .sort((a, b) => a.hora.localeCompare(b.hora))
      .map(({ hora, concepto, comentario, jugador, medio, monto, cat, usuario }) => ({ hora, concepto, comentario, jugador, medio, monto, cat, usuario })),
    egresos_detalle: movs.filter(x => x.tipo === 'egreso')
      .map(({ hora, concepto, comentario, monto, cat, medio, usuario }) => ({ hora, concepto, comentario, monto, cat, medio, usuario })),
    notas: movs.filter(x => x.comentario)
      .map(({ hora, concepto, comentario, monto, jugador }) => ({ hora, concepto, comentario, monto, jugador })),
    arqueos: turnos,
    cierre_caja: ultimo ? { efectivo: ultimo.contado, hora: ultimo.cierre, responsable: ultimo.responsable } : null,
    diferencias_caja: r0(cerrados.reduce((s, t) => s + (t.diferencia || 0), 0)),
  };
}

export async function sincronizarCaja({ desde } = {}) {
  if (!configurado()) return { ok: false, motivo: 'Faltan ATC_EMAIL, ATC_CLAVE o ATC_CLUB_ID' };
  const hoy = hoyAR();
  const ayer = sumarDias(hoy, -1);
  if (!desde) {
    // Si hay días guardados con una versión vieja del cálculo, se recalcula todo desde el principio
    const { rows: [u] } = await query(
      `SELECT to_char(MAX(fecha), 'YYYY-MM-DD') AS ult,
              COUNT(*) FILTER (WHERE COALESCE((resumen->>'version')::int, 0) < $1) AS viejos
       FROM caja_diaria`, [VERSION]);
    desde = !u?.ult || Number(u.viejos) > 0 ? PRIMER_DIA : sumarDias(u.ult < ayer ? u.ult : hoy, -(DIAS_A_REFRESCAR - 1));
  }
  if (desde < PRIMER_DIA) desde = PRIMER_DIA;
  const token = await login();
  const [movs, arqueos, ventas] = await Promise.all([
    traerMovimientos(token, desde, hoy), traerArqueos(token, desde), traerVentas(token, desde, hoy)]);
  const porDia = {};
  for (let d = desde; d <= hoy; d = sumarDias(d, 1)) porDia[d] = { movs: [], arqueos: [], ventas: [] };
  for (const m of movs) { const x = clasificar(m); porDia[x.dia]?.movs.push(x); }
  for (const a of arqueos) porDia[diaOperativo(a.opened_at)]?.arqueos.push(a);
  for (const v of ventas) { const x = clasificarVenta(v); porDia[x.dia]?.ventas.push(x); }
  for (const [fecha, { movs: ms, arqueos: as, ventas: vs }] of Object.entries(porDia)) {
    if (!ms.length && !as.length && !vs.length) { await query('DELETE FROM caja_diaria WHERE fecha = $1', [fecha]); continue; }
    const resumen = resumirDia(ms, as, vs);
    resumen.version = VERSION;
    resumen.en_curso = fecha === hoy;
    await query(
      `INSERT INTO caja_diaria (fecha, resumen, actualizado) VALUES ($1, $2, NOW())
       ON CONFLICT (fecha) DO UPDATE SET resumen = EXCLUDED.resumen, actualizado = NOW()`,
      [fecha, JSON.stringify(resumen)]);
  }
  return { ok: true, desde, hasta: hoy, movimientos: movs.length, arqueos: arqueos.length };
}

export function iniciarSincronizacionCaja() {
  if (!configurado()) { console.log('Caja diaria ATC: sin ATC_EMAIL/ATC_CLAVE/ATC_CLUB_ID, no se sincroniza'); return; }
  const correr = () => sincronizarCaja()
    .then(r => console.log('Caja diaria ATC:', JSON.stringify(r)))
    .catch(err => console.error('Caja diaria ATC: error', err.message));
  correr();
  setInterval(correr, CADA_MS);
}
