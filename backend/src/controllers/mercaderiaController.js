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
    const { rows } = await query(`SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, resumen->'vendido' AS v
             FROM caja_diaria WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha`, [desde, hasta]);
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
