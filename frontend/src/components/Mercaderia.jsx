import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getMercaderia } from '../api/egresos';
import { fmtARS, todayStr, labelStyle } from '../utils/config';

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const fmtDia = f => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
const diaLargo = f => `${DIAS[new Date(f + 'T12:00:00').getDay()]} ${fmtDia(f)}`;
const sumar = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const caja = { background: 'var(--surface2)', borderRadius: '.75rem', padding: '.6rem .85rem', marginBottom: '.5rem' };

const PERIODOS = [
  { id: 'hoy', label: 'Hoy', rango: h => [h, h] },
  { id: '7', label: '7 días', rango: h => [sumar(h, -6), h] },
  { id: 'mes', label: 'Este mes', rango: h => [`${h.slice(0, 7)}-01`, h] },
  { id: '30', label: '30 días', rango: h => [sumar(h, -29), h] },
];

function exportarCsv(d) {
  const fechas = [...d.dias].map(x => x.fecha).sort();
  const cab = ['Producto', 'Tipo', 'Unidades', 'Monto', 'Precio promedio', ...fechas.map(fmtDia)];
  const filas = d.productos.map(p => [p.concepto, p.cat, p.cantidad, p.monto, p.precio_promedio, ...fechas.map(f => p.por_dia[f] || 0)]);
  const csv = [cab, ...filas].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `mercaderia-${d.desde}-a-${d.hasta}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export default function Mercaderia() {
  const { token } = useAuth();
  const hoy = todayStr();
  const [periodo, setPeriodo] = useState('7');
  const [rango, setRango] = useState(PERIODOS[1].rango(hoy));
  const [vista, setVista] = useState('productos');   // 'productos' | 'dias'
  const [filtro, setFiltro] = useState('');
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    getMercaderia(token, rango[0], rango[1]).then(setD).catch(e => setError(e.message));
  }, [token, rango]);

  function elegir(p) { setPeriodo(p.id); setRango(p.rango(hoy)); }
  const f = filtro.trim().toLowerCase();
  const productos = d ? d.productos.filter(p => !f || p.concepto.toLowerCase().includes(f)) : [];

  return (
    <div>
      <section className="section" style={{ marginBottom: '1rem' }}>
        <div className="chip-group" style={{ marginBottom: '.6rem' }}>
          {PERIODOS.map(p => (
            <button key={p.id} type="button" className={`chip ${periodo === p.id ? 'active' : ''}`} onClick={() => elegir(p)}>{p.label}</button>
          ))}
          <button type="button" className={`chip ${periodo === 'otro' ? 'active' : ''}`} onClick={() => setPeriodo('otro')}>Elegir fechas</button>
        </div>
        {periodo === 'otro' && (
          <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '.6rem' }}>
            <input type="date" value={rango[0]} max={rango[1]} onChange={e => setRango([e.target.value, rango[1]])} />
            <span>a</span>
            <input type="date" value={rango[1]} min={rango[0]} max={hoy} onChange={e => setRango([rango[0], e.target.value])} />
          </div>
        )}
        {d && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '.6rem' }}>
            <div style={caja}><div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>UNIDADES VENDIDAS</div><b style={{ fontSize: '1.3rem' }}>{d.total_unidades}</b></div>
            <div style={caja}><div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>TOTAL VENDIDO</div><b style={{ fontSize: '1.3rem' }}>{fmtARS(d.total_monto)}</b></div>
            <div style={caja}><div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>PROMEDIO POR DÍA</div><b style={{ fontSize: '1.3rem' }}>{fmtARS(d.dias_con_ventas ? d.total_monto / d.dias_con_ventas : 0)}</b></div>
          </div>
        )}
      </section>

      {error && <p className="error">{error}</p>}
      {!d && !error && <p className="loading">Cargando…</p>}

      {d && (
        <section className="section" style={{ marginBottom: '1rem' }}>
          <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '.75rem' }}>
            <div className="chip-group">
              <button type="button" className={`chip ${vista === 'productos' ? 'active' : ''}`} onClick={() => setVista('productos')}>Por producto</button>
              <button type="button" className={`chip ${vista === 'dias' ? 'active' : ''}`} onClick={() => setVista('dias')}>Por día</button>
              <button type="button" className={`chip ${vista === 'comparativo' ? 'active' : ''}`} onClick={() => setVista('comparativo')}>Comprado vs vendido</button>
            </div>
            <button className="btn-secondary" style={{ marginLeft: 'auto', fontSize: '.8rem', padding: '.3rem .7rem' }} onClick={() => exportarCsv(d)}>Descargar reporte</button>
          </div>

          {vista === 'comparativo' ? (<>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '.6rem', marginBottom: '.75rem' }}>
              <div style={caja}><div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>COMPRADO</div><b style={{ fontSize: '1.2rem' }}>{fmtARS(d.total_comprado)}</b>
                <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>{d.total_comprado_u} unidades</div></div>
              <div style={caja}><div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>VENDIDO</div><b style={{ fontSize: '1.2rem' }}>{fmtARS(d.total_monto)}</b>
                <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>{d.total_unidades} unidades</div></div>
              <div style={caja}><div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>DIFERENCIA</div>
                <b style={{ fontSize: '1.2rem', color: d.total_monto - d.total_comprado >= 0 ? 'var(--green)' : '#e11d48' }}>{fmtARS(d.total_monto - d.total_comprado)}</b></div>
            </div>
            <p style={{ margin: '0 0 .6rem', fontSize: '.78rem', color: 'var(--muted)' }}>
              Compras = las cargadas en ATC y las de "+ Compra" en Stock (con lo que se pagó). Si en el período se compró para stock que todavía no se vendió, la diferencia sale más baja.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 4.5rem 4.5rem 6rem', gap: '.4rem', fontSize: '.7rem', color: 'var(--muted)', textTransform: 'uppercase', padding: '.2rem 0' }}>
              <span>Producto</span><span style={{ textAlign: 'right' }}>Compr.</span><span style={{ textAlign: 'right' }}>Vend.</span><span style={{ textAlign: 'right' }}>Diferencia $</span>
            </div>
            {d.comparativo.filter(c => !f || c.concepto.toLowerCase().includes(f)).map(c => (
              <div key={c.concepto} style={{ display: 'grid', gridTemplateColumns: '1fr 4.5rem 4.5rem 6rem', gap: '.4rem', fontSize: '.85rem', padding: '.35rem 0', borderBottom: '1px solid var(--border)' }}>
                <span>{c.concepto}
                  {(c.costo_unitario || c.precio_unitario) && (
                    <span style={{ display: 'block', fontSize: '.72rem', color: 'var(--muted)' }}>
                      {c.costo_unitario ? `costo ${fmtARS(c.costo_unitario)}` : ''}{c.costo_unitario && c.precio_unitario ? ' · ' : ''}{c.precio_unitario ? `venta ${fmtARS(c.precio_unitario)}` : ''}
                    </span>
                  )}
                </span>
                <span style={{ textAlign: 'right' }}>{c.comprado_u || '—'}</span>
                <span style={{ textAlign: 'right' }}>{c.vendido_u || '—'}</span>
                <span style={{ textAlign: 'right', fontWeight: 600, color: c.diferencia >= 0 ? undefined : '#e11d48' }}>{fmtARS(c.diferencia)}</span>
              </div>
            ))}
          </>) : vista === 'productos' ? (<>
            <input placeholder="Buscar producto" value={filtro} onChange={e => setFiltro(e.target.value)} style={{ width: '100%', marginBottom: '.6rem' }} />
            {productos.length === 0 && <p style={{ color: 'var(--muted)' }}>No hay ventas en este período.</p>}
            {productos.map(p => {
              const dias = Object.entries(p.por_dia).sort((a, b) => b[0].localeCompare(a[0]));
              return (
                <details key={`${p.cat}${p.concepto}`} style={caja}>
                  <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '.5rem', fontSize: '.9rem' }}>
                    <span><b>{p.cantidad}</b> × {p.concepto}{p.cat === 'accesorios' && <span style={{ color: 'var(--muted)', fontSize: '.75rem' }}> · accesorio</span>}</span>
                    <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtARS(p.monto)}</span>
                  </summary>
                  <p style={{ margin: '.4rem 0', fontSize: '.78rem', color: 'var(--muted)' }}>Precio promedio {fmtARS(p.precio_promedio)} · {(p.cantidad / Math.max(d.dias_con_ventas, 1)).toFixed(1).replace('.', ',')} por día</p>
                  {dias.map(([fecha, n]) => (
                    <div key={fecha} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.84rem', padding: '.2rem 0', borderBottom: '1px solid var(--border)' }}>
                      <span>{diaLargo(fecha)}</span><span>{n}</span>
                    </div>
                  ))}
                </details>
              );
            })}
          </>) : (<>
            {d.dias.length === 0 && <p style={{ color: 'var(--muted)' }}>No hay ventas en este período.</p>}
            {d.dias.map(x => (
              <details key={x.fecha} style={caja}>
                <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '.5rem', fontSize: '.9rem' }}>
                  <span><b>{diaLargo(x.fecha)}</b> <span style={{ color: 'var(--muted)', fontSize: '.78rem' }}>· {x.cantidad} unidades</span></span>
                  <span style={{ fontWeight: 700 }}>{fmtARS(x.monto)}</span>
                </summary>
                {x.productos.map(p => (
                  <div key={`${p.cat}${p.concepto}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.84rem', padding: '.25rem 0', borderBottom: '1px solid var(--border)' }}>
                    <span>{p.cantidad} × {p.concepto}</span><span>{fmtARS(p.monto)}</span>
                  </div>
                ))}
              </details>
            ))}
          </>)}
        </section>
      )}

      {vista !== 'comparativo' && d?.compras?.length > 0 && (
        <section className="section">
          <p style={labelStyle}>Compras de mercadería del período</p>
          {d.compras.map(c => (
            <div key={c.concepto} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.86rem', padding: '.3rem 0', borderBottom: '1px solid var(--border)' }}>
              <span>{c.cantidad} × {c.concepto}</span><span>{fmtARS(c.monto)}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
