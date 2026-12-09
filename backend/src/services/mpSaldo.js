// Mercado Pago de Yungas: saldo disponible y plata por acreditar (para "Plata del club hoy").
// Necesita MP_ACCESS_TOKEN (token de producción de la cuenta de MP de Yungas); sin ella no hace nada.
const API = 'https://api.mercadopago.com';
const DIAS_HISTORIA = 45;   // cobros que se miran para saber qué falta acreditar
const ANULADOS = ['refunded', 'cancelled', 'charged_back'];

export const configurado = () => Boolean(process.env.MP_ACCESS_TOKEN);
const r2 = v => Math.round(v * 100) / 100 || 0;
const fechaAR = iso => new Date(Date.parse(iso) - 3 * 3600e3).toISOString();

async function mp(ruta, { method = 'GET', body, texto = false } = {}) {
  const r = await fetch(`${API}${ruta}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = texto ? await r.text() : await r.json().catch(() => null);
  return { status: r.status, ok: r.ok, data };
}

// CSV simple con comillas; detecta el separador mirando el encabezado
function parsearCsv(txt) {
  const lineas = txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lineas.length) return [];
  const sep = (lineas[0].match(/;/g) || []).length > (lineas[0].match(/,/g) || []).length ? ';' : ',';
  const partir = l => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === sep && !q) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  };
  const cab = partir(lineas[0]).map(s => s.trim());
  return lineas.slice(1).map(l => Object.fromEntries(partir(l).map((v, i) => [cab[i], v])));
}

let miId = null;
async function miUsuario() {
  if (miId) return miId;
  const r = await mp('/users/me');
  if (!r.ok) throw new Error(`MP rechazó el token (${r.status})`);
  return (miId = String(r.data.id));
}

// Saldo disponible: última fila con datos del último Reporte de Liquidaciones
async function saldoDisponible() {
  const lista = await mp('/v1/account/release_report/list');
  if (!lista.ok) throw new Error(`MP release_report/list respondió ${lista.status}`);
  const ultimo = (lista.data || []).filter(r => r.file_name)
    .sort((a, b) => String(a.date_created).localeCompare(String(b.date_created))).pop();
  if (!ultimo) return { saldo: null, al: null };
  const arch = await mp(`/v1/account/release_report/${encodeURIComponent(ultimo.file_name)}`, { texto: true });
  if (!arch.ok) throw new Error(`MP no dejó bajar el reporte (${arch.status})`);
  const filas = parsearCsv(arch.data).filter(f => f.BALANCE_AMOUNT && (f.DESCRIPTION || f.SOURCE_ID));
  const f = filas[filas.length - 1];
  return { saldo: f ? Number(f.BALANCE_AMOUNT) : null, al: f?.DATE || ultimo.date_created };
}

// Cobros recibidos de los últimos N días
async function traerCobros(nDias) {
  const yo = await miUsuario();
  const todos = [];
  for (let offset = 0; offset < 3000; offset += 100) {
    const r = await mp(`/v1/payments/search?sort=date_created&criteria=desc&collector.id=${yo}&range=date_created`
      + `&begin_date=NOW-${nDias}DAYS&end_date=NOW&limit=100&offset=${offset}`);
    if (!r.ok) throw new Error(`MP payments/search respondió ${r.status}`);
    const lote = r.data.results || [];
    todos.push(...lote);
    if (lote.length < 100) break;
  }
  return todos;
}

let cache = null;
export async function saldoMp({ forzar = false } = {}) {
  if (!configurado()) return { ok: false, motivo: 'Falta MP_ACCESS_TOKEN' };
  if (!forzar && cache && Date.now() - cache.t < 10 * 60e3) return cache.r;
  const [disp, cobros] = await Promise.all([saldoDisponible(), traerCobros(DIAS_HISTORIA)]);
  const ahora = Date.now();
  const pendientes = cobros.filter(p => p.status === 'approved' && !ANULADOS.includes(p.status)
    && p.money_release_status !== 'released' && p.money_release_date && Date.parse(p.money_release_date) > ahora);
  const neto = p => Number(p.transaction_details?.net_received_amount ?? p.transaction_amount) || 0;
  const fechas = pendientes.map(p => fechaAR(p.money_release_date).slice(0, 10)).sort();
  const r = {
    ok: true,
    disponible: disp.saldo, disponible_al: disp.al,
    por_acreditar: r2(pendientes.reduce((s, p) => s + neto(p), 0)),
    acredita_hasta: fechas[fechas.length - 1] || null,
  };
  cache = { t: Date.now(), r };
  return r;
}

// GET /api/egresos/mp?forzar=1
export async function getMp(req, res, next) {
  try {
    const r = await saldoMp({ forzar: req.query.forzar === '1' });
    if (!r.ok) return res.status(503).json({ error: r.motivo });
    res.json(r);
  } catch (err) { next(err); }
}

// Reporte de Liquidaciones: hay que configurarlo una vez por cuenta y pedirlo para tener saldo al día
const COLUMNAS = ['DATE', 'SOURCE_ID', 'EXTERNAL_REFERENCE', 'RECORD_TYPE', 'DESCRIPTION', 'NET_CREDIT_AMOUNT',
  'NET_DEBIT_AMOUNT', 'GROSS_AMOUNT', 'MP_FEE_AMOUNT', 'TAXES_AMOUNT', 'PAYMENT_METHOD', 'BALANCE_AMOUNT', 'TRANSACTION_DATE'];
async function asegurarConfig() {
  const c = await mp('/v1/account/release_report/config');
  if (c.ok) return;
  await mp('/v1/account/release_report/config', { method: 'POST', body: {
    file_name_prefix: 'yungas-liquidaciones', include_withdrawal: true, check_available_balance: true,
    compensate_detail: false, display_timezone: 'GMT-03', frequency: { hour: 6, type: 'daily', value: 1 },
    columns: COLUMNAS.map(key => ({ key })) } });
}
async function pedirReporte() {
  const fin = new Date(Date.now() + 864e5); fin.setUTCHours(2, 59, 59, 0);   // mañana 23:59:59 AR
  const ini = new Date(fin.getTime() - 3 * 864e5);
  const r = await mp('/v1/account/release_report', { method: 'POST',
    body: { begin_date: ini.toISOString().replace('.000', ''), end_date: fin.toISOString().replace('.000', '') } });
  console.log(`[MP] pedido de reporte de liquidaciones: ${r.status}`);
}

// Al arrancar y cada 3 horas pide un reporte nuevo, así el saldo disponible está al día
export function iniciarMp() {
  if (!configurado()) return;
  const pedir = () => asegurarConfig().then(pedirReporte).catch(e => console.error(`[MP] no se pudo pedir el reporte: ${e.message}`));
  pedir();
  setInterval(pedir, 3 * 3600e3);
}
