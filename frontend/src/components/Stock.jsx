import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getStock, guardarConteo, crearMovimientoStock, borrarMovimientoStock } from '../api/egresos';
import { todayStr, labelStyle, iconBtn } from '../utils/config';

const fmtDia = f => f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—';
const fmtN = n => n == null ? '—' : String(Math.round(n * 100) / 100).replace('.', ',');
const caja = { background: 'var(--surface2)', borderRadius: '.75rem', padding: '.6rem .85rem', marginBottom: '.5rem' };

// Contar stock: una fila por producto con lo contado y el mínimo
function Conteo({ productos, token, onListo }) {
  const [fecha, setFecha] = useState(todayStr());
  const [valores, setValores] = useState(() => Object.fromEntries(productos.map(p => [p.concepto, { conteo: '', minimo: p.minimo ? String(p.minimo) : '' }])));
  const [nuevo, setNuevo] = useState('');
  const [filtro, setFiltro] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (c, k, v) => setValores(x => ({ ...x, [c]: { ...(x[c] || { conteo: '', minimo: '' }), [k]: v } }));
  async function guardar() {
    const items = Object.entries(valores).filter(([, v]) => v.conteo !== '' || v.minimo !== '')
      .map(([concepto, v]) => ({ concepto, conteo: v.conteo, minimo: v.minimo }));
    if (!items.length) { alert('Cargá al menos un producto'); return; }
    setGuardando(true);
    try { await guardarConteo(token, { fecha, items }); onListo(); }
    catch (e) { alert(e.message); }
    finally { setGuardando(false); }
  }
  const nombres = Object.keys(valores).filter(c => !filtro || c.toLowerCase().includes(filtro.toLowerCase())).sort();
  return (
    <section className="section" style={{ marginBottom: '1rem' }}>
      <p style={labelStyle}>Contar stock</p>
      <p style={{ margin: '0 0 .6rem', fontSize: '.8rem', color: 'var(--muted)' }}>
        Cargá lo que hay de cada producto. El conteo vale <b>al inicio del día</b> que elijas (antes de abrir): desde ese día se restan las ventas de ATC y se suman las compras.
        Dejá vacío lo que no contaste. El mínimo es para que te avise.
      </p>
      <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', marginBottom: '.6rem', flexWrap: 'wrap' }}>
        <label style={{ fontSize: '.85rem' }}>Contado al inicio del</label>
        <input type="date" value={fecha} max={todayStr()} onChange={e => setFecha(e.target.value)} />
        <input placeholder="Buscar producto" value={filtro} onChange={e => setFiltro(e.target.value)} style={{ flex: 1, minWidth: '8rem' }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 5rem 5rem', gap: '.4rem', fontSize: '.72rem', color: 'var(--muted)', textTransform: 'uppercase' }}>
        <span>Producto</span><span>Hay</span><span>Mínimo</span>
      </div>
      {nombres.map(c => (
        <div key={c} style={{ display: 'grid', gridTemplateColumns: '1fr 5rem 5rem', gap: '.4rem', alignItems: 'center', padding: '.2rem 0', borderBottom: '1px solid var(--border)' }}>
          <span style={{ fontSize: '.86rem' }}>{c}</span>
          <input inputMode="decimal" value={valores[c].conteo} onChange={e => set(c, 'conteo', e.target.value)} />
          <input inputMode="decimal" value={valores[c].minimo} onChange={e => set(c, 'minimo', e.target.value)} />
        </div>
      ))}
      <div style={{ display: 'flex', gap: '.4rem', marginTop: '.6rem' }}>
        <input placeholder="Agregar producto que no aparece (como figura en ATC)" value={nuevo} onChange={e => setNuevo(e.target.value)} style={{ flex: 1 }} />
        <button className="btn-secondary" type="button" onClick={() => { if (nuevo.trim()) { set(nuevo.trim(), 'conteo', ''); setNuevo(''); } }}>Agregar</button>
      </div>
      <div className="form-actions" style={{ marginTop: '.8rem' }}>
        <button className="btn-secondary" onClick={onListo}>Cancelar</button>
        <button className="btn-primary" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar conteo'}</button>
      </div>
    </section>
  );
}

function Compra({ productos, token, onListo }) {
  const [f, setF] = useState({ concepto: productos[0]?.concepto || '', cantidad: '', monto: '', fecha: todayStr(), tipo: 'compra', nota: '' });
  const [guardando, setGuardando] = useState(false);
  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    try { await crearMovimientoStock(token, f); onListo(); }
    catch (err) { alert(err.message); }
    finally { setGuardando(false); }
  }
  return (
    <section className="section" style={{ marginBottom: '1rem' }}>
      <form className="tx-form" onSubmit={guardar}>
        <h3>{f.tipo === 'compra' ? 'Cargar compra' : 'Ajustar stock'}</h3>
        <div className="chip-group" style={{ marginBottom: '.6rem' }}>
          <button type="button" className={`chip ${f.tipo === 'compra' ? 'active' : ''}`} onClick={() => setF({ ...f, tipo: 'compra' })}>Compra</button>
          <button type="button" className={`chip ${f.tipo === 'ajuste' ? 'active' : ''}`} onClick={() => setF({ ...f, tipo: 'ajuste' })}>Ajuste (rotura, consumo, regalo…)</button>
        </div>
        <div className="form-row"><label>Producto</label>
          <input list="productos-stock" value={f.concepto} onChange={e => setF({ ...f, concepto: e.target.value })} />
          <datalist id="productos-stock">{productos.map(p => <option key={p.concepto} value={p.concepto} />)}</datalist>
        </div>
        <div className="form-row"><label>Unidades</label>
          <input inputMode="decimal" placeholder={f.tipo === 'ajuste' ? 'Ej: -2 si se rompieron 2' : 'Ej: 24'} value={f.cantidad} onChange={e => setF({ ...f, cantidad: e.target.value })} />
        </div>
        {f.tipo === 'compra' && (
          <div className="form-row"><label>Total pagado $</label>
            <input inputMode="decimal" placeholder="Opcional, para el comparativo" value={f.monto} onChange={e => setF({ ...f, monto: e.target.value })} />
          </div>
        )}
        <div className="form-row"><label>Fecha</label><input type="date" value={f.fecha} onChange={e => setF({ ...f, fecha: e.target.value })} /></div>
        <div className="form-row"><label>Nota</label><input placeholder="Proveedor, factura… (opcional)" value={f.nota} onChange={e => setF({ ...f, nota: e.target.value })} /></div>
        <div className="form-actions">
          <button type="button" className="btn-secondary" onClick={onListo}>Cancelar</button>
          <button className="btn-primary" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </section>
  );
}

export default function Stock() {
  const { token } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [modo, setModo] = useState(null);   // null | 'conteo' | 'compra'
  const [tick, setTick] = useState(0);
  const [filtro, setFiltro] = useState('');

  useEffect(() => { getStock(token).then(setD).catch(e => setError(e.message)); }, [token, tick]);
  const listo = () => { setModo(null); setTick(t => t + 1); };

  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="loading">Cargando…</p>;
  if (modo === 'conteo') return <Conteo productos={d.productos} token={token} onListo={listo} />;
  if (modo === 'compra') return <Compra productos={d.productos} token={token} onListo={listo} />;

  const f = filtro.trim().toLowerCase();
  const lista = d.productos.filter(p => !f || p.concepto.toLowerCase().includes(f));
  const contados = lista.filter(p => p.stock != null);
  const sinContar = lista.filter(p => p.stock == null);

  return (
    <div>
      <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <button className="btn-primary" onClick={() => setModo('conteo')}>Contar stock</button>
        <button className="btn-secondary" onClick={() => setModo('compra')}>+ Compra / ajuste</button>
      </div>

      {d.avisos.length > 0 && (
        <section className="section" style={{ marginBottom: '1rem', border: '1px solid #f59e0b' }}>
          <p style={{ ...labelStyle, color: '#f59e0b' }}>⚠ Se está quedando con poco</p>
          {d.avisos.map(p => (
            <div key={p.concepto} style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', fontSize: '.88rem', padding: '.3rem 0', borderBottom: '1px solid var(--border)' }}>
              <span><b>{p.concepto}</b> <span style={{ color: '#f59e0b', fontSize: '.78rem' }}>· {p.aviso}</span></span>
              <span style={{ whiteSpace: 'nowrap' }}>quedan <b>{fmtN(p.stock)}</b></span>
            </div>
          ))}
        </section>
      )}

      <section className="section" style={{ marginBottom: '1rem' }}>
        <p style={labelStyle}>Stock actual</p>
        {d.productos.every(p => p.stock == null) && (
          <p style={{ fontSize: '.85rem', color: 'var(--muted)' }}>Todavía no hay conteos. Tocá <b>Contar stock</b> y cargá lo que hay de cada producto.</p>
        )}
        <input placeholder="Buscar producto" value={filtro} onChange={e => setFiltro(e.target.value)} style={{ width: '100%', marginBottom: '.6rem' }} />
        {contados.map(p => (
          <details key={p.concepto} style={{ ...caja, borderLeft: p.aviso ? '3px solid #f59e0b' : 'none' }}>
            <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '.5rem', fontSize: '.9rem' }}>
              <span>{p.concepto}</span>
              <span style={{ whiteSpace: 'nowrap' }}><b style={{ fontSize: '1.05rem' }}>{fmtN(p.stock)}</b>{p.minimo ? <span style={{ color: 'var(--muted)', fontSize: '.75rem' }}> / mín {fmtN(p.minimo)}</span> : null}</span>
            </summary>
            <div style={{ fontSize: '.8rem', color: 'var(--muted)', marginTop: '.4rem', lineHeight: 1.5 }}>
              Contado {fmtN(p.conteo)} al inicio del {fmtDia(p.conteo_fecha)} · + compras {fmtN(p.comprado)} · − vendido {fmtN(p.vendido)}<br />
              Se venden {fmtN(p.por_dia)} por día{p.alcanza != null ? ` · alcanza para unos ${p.alcanza} días` : ''}
            </div>
          </details>
        ))}
        {sinContar.length > 0 && (
          <details style={{ marginTop: '.6rem' }}>
            <summary style={{ cursor: 'pointer', fontSize: '.85rem', color: 'var(--muted)' }}>Sin contar ({sinContar.length})</summary>
            {sinContar.map(p => (
              <div key={p.concepto} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.84rem', padding: '.25rem 0', borderBottom: '1px solid var(--border)' }}>
                <span>{p.concepto}</span><span style={{ color: 'var(--muted)' }}>{fmtN(p.por_dia)} por día</span>
              </div>
            ))}
          </details>
        )}
      </section>

      {d.movimientos.length > 0 && (
        <section className="section">
          <p style={labelStyle}>Compras y ajustes cargados</p>
          {d.movimientos.map(m => (
            <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', fontSize: '.85rem', padding: '.3rem 0', borderBottom: '1px solid var(--border)' }}>
              <span>{fmtDia(m.fecha)} · {m.tipo === 'compra' ? 'Compra' : 'Ajuste'} · {m.concepto}{m.nota ? <span style={{ color: 'var(--muted)' }}> · {m.nota}</span> : null}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <b>{m.cantidad > 0 ? '+' : ''}{fmtN(m.cantidad)}</b>{m.monto ? <span style={{ color: 'var(--muted)' }}>${fmtN(m.monto)}</span> : null}
                <button style={{ ...iconBtn, fontSize: '1.1rem' }} title="Borrar"
                  onClick={async () => { if (confirm('¿Borrar este movimiento?')) { await borrarMovimientoStock(token, m.id); setTick(t => t + 1); } }}>×</button>
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
