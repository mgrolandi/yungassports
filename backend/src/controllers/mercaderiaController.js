import { query } from '../utils/db.js';

const r0 = v => Math.round((Number(v) || 0) * 100) / 100 || 0;
const hoyAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const esFecha = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

// GET /api/egresos/mercaderia?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
// Lo vendido de cantina y accesorios por producto y por día (de la caja diaria de ATC),
// y las compras de mercadería que se cargaron en ATC.
export async function getMercaderia(req, res, next) {
  const hasta = esFecha(req.query.hasta) ? req.query.hasta : hoyAR();
  const desde = esFecha(req.query.desde) ? req.query.desde : `${hasta.slice(0, 7)}-01`;
  try {
    const [{ rows }, { rows: manuales }] = await Promise.all([
      query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen->'vendido' AS v
             FROM caja_diaria WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha`, [desde, hasta]),
      query(`SELECT concepto, cantidad::float AS cantidad, COALESCE(monto, 0)::float AS monto
             FROM stock_movimientos WHERE tipo = 'compra' AND fecha BETWEEN $1 AND $2`, [desde, hasta]),
    ]);
    const productos = {};
    const dias = [];
    const compras = {};
    for (const { fecha, v } of rows) {
      if (!v) continue;
      const dia = { fecha, cantidad: 0, monto: 0, productos: [] };
      for (const p of v.productos || []) {
        const k = `${p.cat}|${p.concepto}`;
        const t = (productos[k] ??= { concepto: p.concepto, cat: p.cat, cantidad: 0, monto: 0, por_dia: {} });
        t.cantidad += p.cantidad || 0; t.monto = r0(t.monto + p.monto);
        t.por_dia[fecha] = (t.por_dia[fecha] || 0) + (p.cantidad || 0);
        dia.cantidad += p.cantidad || 0; dia.monto = r0(dia.monto + p.monto);
        dia.productos.push({ concepto: p.concepto, cat: p.cat, cantidad: p.cantidad, monto: p.monto });
      }
      for (const c of v.compras || []) {
        const t = (compras[c.concepto] ??= { concepto: c.concepto, cantidad: 0, monto: 0 });
        t.cantidad += c.cantidad || 0; t.monto = r0(t.monto + c.monto);
      }
      dia.productos.sort((a, b) => b.cantidad - a.cantidad);
      if (dia.productos.length) dias.push(dia);
    }
    // Compras cargadas a mano (sección Stock)
    for (const c of manuales) {
      const t = (compras[c.concepto] ??= { concepto: c.concepto, cantidad: 0, monto: 0 });
      t.cantidad += c.cantidad; t.monto = r0(t.monto + c.monto);
    }
    // Comparativo por producto: lo comprado contra lo vendido en el período
    const comp = {};
    for (const p of Object.values(productos)) {
      const c = (comp[p.concepto] ??= { concepto: p.concepto, vendido_u: 0, vendido: 0, comprado_u: 0, comprado: 0 });
      c.vendido_u += p.cantidad; c.vendido = r0(c.vendido + p.monto);
    }
    for (const x of Object.values(compras)) {
      const c = (comp[x.concepto] ??= { concepto: x.concepto, vendido_u: 0, vendido: 0, comprado_u: 0, comprado: 0 });
      c.comprado_u += x.cantidad; c.comprado = r0(c.comprado + x.monto);
    }
    const comparativo = Object.values(comp).map(c => ({ ...c,
      diferencia: r0(c.vendido - c.comprado),
      costo_unitario: c.comprado_u && c.comprado ? r0(c.comprado / c.comprado_u) : null,
      precio_unitario: c.vendido_u ? r0(c.vendido / c.vendido_u) : null,
    })).sort((a, b) => (b.vendido + b.comprado) - (a.vendido + a.comprado));
    const lista = Object.values(productos)
      .map(p => ({ ...p, precio_promedio: p.cantidad ? r0(p.monto / p.cantidad) : 0 }))
      .sort((a, b) => b.cantidad - a.cantidad);
    res.json({
      desde, hasta,
      total_unidades: lista.reduce((s, p) => s + p.cantidad, 0),
      total_monto: r0(lista.reduce((s, p) => s + p.monto, 0)),
      dias_con_ventas: dias.length,
      productos: lista,
      dias: dias.reverse(),
      compras: Object.values(compras).sort((a, b) => b.monto - a.monto),
      comparativo,
      total_comprado: r0(Object.values(compras).reduce((s, c) => s + c.monto, 0)),
      total_comprado_u: Object.values(compras).reduce((s, c) => s + c.cantidad, 0),
    });
  } catch (err) { next(err); }
}

// ── Stock ──
const sumarDias = (dia, n) => { const [y, m, d] = dia.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const DIAS_PROMEDIO = 14;   // para estimar cuántos días alcanza
const DIAS_AVISO = 3;       // avisar si alcanza para esto o menos

// GET /api/egresos/stock
export async function getStock(req, res, next) {
  try {
    const hoy = hoyAR();
    const [{ rows: prods }, { rows: movs }] = await Promise.all([
      query(`SELECT concepto, conteo::float AS conteo, to_char(conteo_fecha, 'YYYY-MM-DD') AS conteo_fecha, minimo::float AS minimo
             FROM stock_productos`),
      query(`SELECT id, concepto, to_char(fecha, 'YYYY-MM-DD') AS fecha, cantidad::float AS cantidad, monto::float AS monto, tipo, nota
             FROM stock_movimientos ORDER BY fecha DESC, id DESC`),
    ]);
    const desdeConteo = prods.filter(p => p.conteo_fecha).map(p => p.conteo_fecha).sort()[0];
    const desde = [desdeConteo, sumarDias(hoy, -60)].filter(Boolean).sort()[0];
    const { rows: dias } = await query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen->'vendido' AS v FROM caja_diaria WHERE fecha >= $1`, [desde]);

    const items = {};
    const item = (concepto, cat) => (items[concepto] ??= { concepto, cat: cat || 'cantina', ventas: [], compras_atc: [] });
    for (const { fecha, v } of dias) {
      for (const p of v?.productos || []) item(p.concepto, p.cat).ventas.push({ fecha, cantidad: p.cantidad || 0 });
      for (const c of v?.compras || []) item(c.concepto).compras_atc.push({ fecha, cantidad: c.cantidad || 0 });
    }
    for (const p of prods) Object.assign(item(p.concepto), { conteo: p.conteo, conteo_fecha: p.conteo_fecha, minimo: p.minimo });

    const inicioProm = sumarDias(hoy, -DIAS_PROMEDIO);
    const lista = Object.values(items).map(it => {
      const desde = it.conteo_fecha;
      const suma = (arr, f) => arr.filter(f).reduce((s, x) => s + x.cantidad, 0);
      const vendido = desde ? suma(it.ventas, x => x.fecha >= desde) : null;
      const compradoAtc = desde ? suma(it.compras_atc, x => x.fecha >= desde) : null;
      const manual = desde ? suma(movs.filter(m => m.concepto === it.concepto), m => m.fecha >= desde) : null;
      const stock = it.conteo != null && desde ? r0(it.conteo + compradoAtc + manual - vendido) : null;
      const porDia = r0(suma(it.ventas, x => x.fecha >= inicioProm && x.fecha < hoy) / DIAS_PROMEDIO);
      const alcanza = stock != null && porDia > 0 ? Math.floor(stock / porDia) : null;
      const minimo = it.minimo || 0;
      const aviso = stock == null ? null
        : stock <= 0 ? 'sin stock'
        : minimo > 0 && stock <= minimo ? 'bajo el mínimo'
        : alcanza != null && alcanza <= DIAS_AVISO ? `alcanza para ${alcanza} día${alcanza === 1 ? '' : 's'}`
        : null;
      return { concepto: it.concepto, cat: it.cat, conteo: it.conteo ?? null, conteo_fecha: desde || null, minimo,
        vendido, comprado: desde ? r0(compradoAtc + manual) : null, stock, por_dia: porDia, alcanza, aviso };
    }).sort((a, b) => (b.aviso ? 1 : 0) - (a.aviso ? 1 : 0) || a.concepto.localeCompare(b.concepto));

    res.json({
      hoy,
      avisos: lista.filter(p => p.aviso),
      productos: lista,
      sin_contar: lista.filter(p => p.stock == null).length,
      movimientos: movs.slice(0, 100),
    });
  } catch (err) { next(err); }
}

// PUT /api/egresos/stock/conteo  { fecha, items: [{ concepto, conteo?, minimo? }] }
// conteo vacío = no se cambia el conteo (sirve para ajustar solo el mínimo)
export async function guardarConteo(req, res, next) {
  try {
    const fecha = esFecha(req.body?.fecha) ? req.body.fecha : hoyAR();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const it of items) {
      const concepto = String(it.concepto || '').trim();
      if (!concepto) continue;
      const conteo = it.conteo === '' || it.conteo == null ? null : Number(it.conteo);
      const minimo = it.minimo === '' || it.minimo == null ? null : Number(it.minimo);
      if ((conteo != null && !Number.isFinite(conteo)) || (minimo != null && !Number.isFinite(minimo))) continue;
      await query(
        `INSERT INTO stock_productos (concepto, conteo, conteo_fecha, minimo)
         VALUES ($1, $2, CASE WHEN $2::numeric IS NULL THEN NULL ELSE $3::date END, COALESCE($4, 0))
         ON CONFLICT (concepto) DO UPDATE SET
           conteo       = COALESCE(EXCLUDED.conteo, stock_productos.conteo),
           conteo_fecha = CASE WHEN EXCLUDED.conteo IS NULL THEN stock_productos.conteo_fecha ELSE EXCLUDED.conteo_fecha END,
           minimo       = COALESCE($4, stock_productos.minimo),
           actualizado  = NOW()`,
        [concepto, conteo, fecha, minimo]);
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// POST /api/egresos/stock/movimientos  { concepto, cantidad, fecha, tipo: 'compra'|'ajuste', nota }
export async function crearMovimientoStock(req, res, next) {
  try {
    const concepto = String(req.body?.concepto || '').trim();
    const cantidad = Number(req.body?.cantidad);
    const tipo = req.body?.tipo === 'ajuste' ? 'ajuste' : 'compra';
    const monto = tipo === 'compra' && req.body?.monto !== '' && req.body?.monto != null ? Number(req.body.monto) : null;
    if (!concepto || !Number.isFinite(cantidad) || cantidad === 0) return res.status(400).json({ error: 'Falta producto o cantidad' });
    const fecha = esFecha(req.body?.fecha) ? req.body.fecha : hoyAR();
    await query(`INSERT INTO stock_movimientos (concepto, fecha, cantidad, tipo, nota, usuario, monto) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [concepto, fecha, cantidad, tipo, req.body?.nota || null, req.user?.nombre || null, Number.isFinite(monto) ? monto : null]);
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// DELETE /api/egresos/stock/movimientos/:id
export async function borrarMovimientoStock(req, res, next) {
  try {
    await query('DELETE FROM stock_movimientos WHERE id = $1', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) { next(err); }
}
