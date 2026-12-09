import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  getEgresos, createEgreso, updateEgreso, deleteEgreso,
  createReintegro, deleteReintegro, exportarEgresos,
} from '../api/egresos';

import {
  CATEGORIAS, CUENTAS, SOCIOS, EMPLEADOS, COLORES, PAGE_SIZE, fmtARS, fmtUSD, fmtMix, fmtFecha, todayStr, cap, cuentaLabel, EGRESO_INIT, REINTEGRO_INIT, Chips, labelStyle, iconBtn,
} from '../utils/config';
import GastosMes from '../components/GastosMes';
import CajaDiaria from '../components/CajaDiaria';
import Mercaderia from '../components/Mercaderia';
import Stock from '../components/Stock';
import { getStock } from '../api/egresos';

export default function Egresos() {
  const { token } = useAuth();
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [tick,    setTick]    = useState(0);

  const [panel,   setPanel]   = useState(null); // 'egreso' | 'reintegro' | null
  const [form,    setForm]    = useState(EGRESO_INIT());
  const [rForm,   setRForm]   = useState(REINTEGRO_INIT());
  const [editId,  setEditId]  = useState(null);
  const [saving,  setSaving]  = useState(false);
  const [fError,  setFError]  = useState('');

  const [tab,     setTab]     = useState('egresos'); // 'egresos' | 'reintegros'
  const [filtro,  setFiltro]  = useState(null);      // socio o 'club'
  const [pagina,  setPagina]  = useState(1);

  const [seccion, setSeccion] = useState('egresos'); // 'egresos' | 'mercaderia'
  const [subMerc, setSubMerc] = useState('vendido');  // 'vendido' | 'stock'
  const [avisosStock, setAvisosStock] = useState([]);
  useEffect(() => { getStock(token).then(d => setAvisosStock(d.avisos || [])).catch(() => {}); }, [token, seccion]);

  useEffect(() => {
    setLoading(true);
    getEgresos(token)
      .then(setData)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [token, tick]);

  const recargar = () => setTick(t => t + 1);

  function abrirEgreso() {
    setForm(EGRESO_INIT()); setEditId(null); setFError(''); setPanel('egreso');
  }
  // Precarga lo pendiente con el socio (pesos y dólares)
  function montosPendientes(socio) {
    const p = data.por_socio.find(x => x.socio === socio) || {};
    return [p.pendiente > 0 ? String(p.pendiente) : '', p.pendiente_usd > 0 ? String(p.pendiente_usd) : ''];
  }
  function abrirReintegro(socio) {
    setRForm(REINTEGRO_INIT(socio, ...montosPendientes(socio))); setFError(''); setPanel('reintegro');
  }
  function cerrar() { setPanel(null); setEditId(null); setFError(''); }

  function handleEdit(g) {
    setForm({
      fecha: g.fecha ? g.fecha.slice(0, 10) : todayStr(),
      categoria: g.categoria,
      descripcion: g.descripcion || '',
      monto: g.monto > 0 ? String(g.monto) : '',
      monto_usd: g.monto_usd > 0 ? String(g.monto_usd) : '',
      origen: g.origen,
      cuenta: g.cuenta || 'efectivo',
      socio: g.socio || SOCIOS[0],
      empleado: g.empleado || EMPLEADOS[0],
    });
    setEditId(g.id); setFError(''); setPanel('egreso');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submitEgreso(e) {
    e.preventDefault();
    const monto = Number(form.monto) || 0;
    const monto_usd = Number(form.monto_usd) || 0;
    if (monto <= 0 && monto_usd <= 0) { setFError('Ingresá un monto en pesos o en dólares'); return; }
    if (form.categoria === 'otros' && !form.descripcion.trim()) { setFError('Para "otros" ingresá una descripción'); return; }
    if (form.categoria === 'empleados' && form.empleado === 'Otro' && !form.descripcion.trim()) { setFError('Para "Otro" empleado ingresá una descripción'); return; }
    setSaving(true); setFError('');
    try {
      const body = { ...form, monto, monto_usd };
      if (editId) await updateEgreso(token, editId, body);
      else        await createEgreso(token, body);
      cerrar(); recargar();
    } catch (err) { setFError(err.message); }
    finally { setSaving(false); }
  }

  async function submitReintegro(e) {
    e.preventDefault();
    const monto = Number(rForm.monto) || 0;
    const monto_usd = Number(rForm.monto_usd) || 0;
    if (monto <= 0 && monto_usd <= 0) { setFError('Ingresá un monto en pesos o en dólares'); return; }
    const ps = data.por_socio.find(p => p.socio === rForm.socio) || {};
    if ((monto > (ps.pendiente ?? 0) || monto_usd > (ps.pendiente_usd ?? 0)) &&
        !confirm(`El monto supera lo pendiente con ${rForm.socio} (${fmtMix(ps.pendiente, ps.pendiente_usd)}). ¿Registrar igual?`)) return;
    setSaving(true); setFError('');
    try {
      await createReintegro(token, { ...rForm, monto, monto_usd });
      cerrar(); recargar();
    } catch (err) { setFError(err.message); }
    finally { setSaving(false); }
  }

  async function borrarEgreso(id) {
    if (!confirm('¿Eliminar este egreso?')) return;
    try { await deleteEgreso(token, id); recargar(); } catch (err) { alert(err.message); }
  }
  async function borrarReintegro(id) {
    if (!confirm('¿Eliminar este reintegro?')) return;
    try { await deleteReintegro(token, id); recargar(); } catch (err) { alert(err.message); }
  }
  async function handleExportar() {
    try { await exportarEgresos(token); } catch (err) { alert(err.message); }
  }

  function toggleFiltro(f) { setFiltro(x => x === f ? null : f); setPagina(1); }

  if (seccion === 'mercaderia') return (
    <div className="dashboard">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800 }}>🥤 Mercadería</h2>
        <button className="btn-secondary" onClick={() => setSeccion('egresos')}>← Volver</button>
      </div>
      <div className="chip-group" style={{ marginBottom: '1rem' }}>
        <button type="button" className={`chip ${subMerc === 'vendido' ? 'active' : ''}`} onClick={() => setSubMerc('vendido')}>Lo vendido</button>
        <button type="button" className={`chip ${subMerc === 'stock' ? 'active' : ''}`} onClick={() => setSubMerc('stock')}>Stock</button>
      </div>
      {subMerc === 'stock' ? <Stock /> : <Mercaderia />}
    </div>
  );

  if (loading && !data) return <p className="loading" style={{ padding: '2rem' }}>Cargando...</p>;
  if (error)            return <p className="error"   style={{ padding: '2rem' }}>{error}</p>;

  const egresosFiltrados = data.egresos.filter(g =>
    !filtro ? true : filtro === 'club' ? g.origen === 'club' : g.socio === filtro);
  const reintegrosFiltrados = data.reintegros.filter(r => !filtro || filtro === 'club' || r.socio === filtro);
  const lista         = tab === 'egresos' ? egresosFiltrados : reintegrosFiltrados;
  const totalPaginas  = Math.max(1, Math.ceil(lista.length / PAGE_SIZE));
  const paginaActual  = Math.min(pagina, totalPaginas);
  const visibles      = lista.slice((paginaActual - 1) * PAGE_SIZE, paginaActual * PAGE_SIZE);
  const totalClub     = data.por_cuenta.reduce((s, c) => s + c.total, 0);
  const totalClubUsd  = data.por_cuenta.reduce((s, c) => s + c.total_usd, 0);

  return (
    <div className="dashboard">

      <div style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800 }}>⚽ Yungas Sports</h2>
          <button className="btn-secondary" onClick={() => setSeccion('mercaderia')}>🥤 Mercadería</button>
        </div>
        <p style={{ margin: '.2rem 0 0', color: 'var(--muted)', fontSize: '.85rem' }}>Gastos del club · {SOCIOS.join(' · ')}</p>
      </div>

      {avisosStock.length > 0 && (
        <button onClick={() => { setSeccion('mercaderia'); setSubMerc('stock'); }}
          style={{ width: '100%', textAlign: 'left', marginBottom: '1rem', background: 'rgba(245,158,11,.12)', border: '1px solid #f59e0b',
            borderRadius: '.75rem', padding: '.6rem .85rem', color: 'inherit', cursor: 'pointer', fontSize: '.88rem' }}>
          ⚠ <b>Stock bajo:</b> {avisosStock.slice(0, 4).map(a => `${a.concepto} (${a.aviso})`).join(' · ')}{avisosStock.length > 4 ? ` y ${avisosStock.length - 4} más` : ''}
        </button>
      )}

      <CajaDiaria />

      <GastosMes refresh={tick} onChange={recargar} />

      {/* Totales */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)', borderRadius: '1rem', padding: '1.25rem', color: '#fff' }}>
          <p style={{ margin: '0 0 .4rem', fontSize: '.75rem', opacity: .8, textTransform: 'uppercase', letterSpacing: '.05em' }}>Total egresos</p>
          <p style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, lineHeight: 1.1 }}>{fmtARS(data.total_egresos)}</p>
          {data.total_egresos_usd > 0 && <p style={{ margin: '.3rem 0 0', fontSize: '1rem', fontWeight: 700 }}>{fmtUSD(data.total_egresos_usd)}</p>}
        </div>
        <div style={{ background: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)', borderRadius: '1rem', padding: '1.25rem', color: '#fff' }}>
          <p style={{ margin: '0 0 .4rem', fontSize: '.75rem', opacity: .8, textTransform: 'uppercase', letterSpacing: '.05em' }}>Club debe a socios</p>
          <p style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, lineHeight: 1.1 }}>{fmtARS(data.total_pendiente)}</p>
          {data.total_pendiente_usd !== 0 && <p style={{ margin: '.3rem 0 0', fontSize: '1rem', fontWeight: 700 }}>{fmtUSD(data.total_pendiente_usd)}</p>}
        </div>
      </div>

      {/* Botones */}
      {!panel && (
        <div style={{ marginBottom: '1.25rem', display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
          <button className="btn-primary" onClick={abrirEgreso}>+ Nuevo egreso</button>
          <button className="btn-secondary" onClick={() => abrirReintegro(SOCIOS[0])}>Pagar a socio</button>
          <button className="btn-secondary" onClick={handleExportar}>Exportar</button>
        </div>
      )}

      {/* Form egreso */}
      {panel === 'egreso' && (
        <section className="section">
          <form className="tx-form" onSubmit={submitEgreso}>
            <h3>{editId ? 'Editar egreso' : 'Nuevo egreso'}</h3>
            <div className="form-row">
              <label>Fecha</label>
              <input type="date" value={form.fecha} onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>Concepto</label>
              <select value={form.categoria} onChange={e => setForm(f => ({ ...f, categoria: e.target.value }))}>
                {CATEGORIAS.map(c => <option key={c} value={c}>{cap(c)}</option>)}
              </select>
            </div>
            {form.categoria === 'empleados' && (
              <div className="form-row">
                <label>Empleado</label>
                <Chips options={EMPLEADOS} value={form.empleado} onChange={v => setForm(f => ({ ...f, empleado: v }))} />
              </div>
            )}
            <div className="form-row">
              <label>Descripción{form.categoria === 'otros' || (form.categoria === 'empleados' && form.empleado === 'Otro') ? '' : ' (opcional)'}</label>
              <input type="text" placeholder="Detalle" value={form.descripcion} onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>$ Pesos</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={form.monto} onChange={e => setForm(f => ({ ...f, monto: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>USD</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={form.monto_usd} onChange={e => setForm(f => ({ ...f, monto_usd: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>¿Quién paga?</label>
              <Chips options={[{ id: 'club', label: 'Plata del club' }, { id: 'socio', label: 'Un socio' }]}
                value={form.origen} onChange={v => setForm(f => ({ ...f, origen: v }))} />
            </div>
            {form.origen === 'club' ? (
              <div className="form-row">
                <label>Cuenta del club</label>
                <Chips options={CUENTAS} value={form.cuenta} onChange={v => setForm(f => ({ ...f, cuenta: v }))} />
              </div>
            ) : (
              <div className="form-row">
                <label>Socio</label>
                <Chips options={SOCIOS} value={form.socio} onChange={v => setForm(f => ({ ...f, socio: v }))} />
              </div>
            )}
            {fError && <p className="error">{fError}</p>}
            <div className="form-actions">
              <button type="button" className="btn-secondary" onClick={cerrar}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Guardando...' : 'Guardar'}</button>
            </div>
          </form>
        </section>
      )}

      {/* Form reintegro */}
      {panel === 'reintegro' && (
        <section className="section">
          <form className="tx-form" onSubmit={submitReintegro}>
            <h3>Pagar a socio con plata del club</h3>
            <div className="form-row">
              <label>Socio</label>
              <Chips options={SOCIOS} value={rForm.socio} onChange={v => {
                const [monto, monto_usd] = montosPendientes(v);
                setRForm(f => ({ ...f, socio: v, monto, monto_usd }));
              }} />
              <p style={{ margin: '.35rem 0 0', fontSize: '.8rem', color: 'var(--muted)' }}>
                Pendiente: {(ps => fmtMix(ps?.pendiente, ps?.pendiente_usd))(data.por_socio.find(p => p.socio === rForm.socio))}
              </p>
            </div>
            <div className="form-row">
              <label>Fecha</label>
              <input type="date" value={rForm.fecha} onChange={e => setRForm(f => ({ ...f, fecha: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>$ Pesos</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={rForm.monto} onChange={e => setRForm(f => ({ ...f, monto: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>USD</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={rForm.monto_usd} onChange={e => setRForm(f => ({ ...f, monto_usd: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>Sale de</label>
              <Chips options={CUENTAS} value={rForm.cuenta} onChange={v => setRForm(f => ({ ...f, cuenta: v }))} />
            </div>
            <div className="form-row">
              <label>Nota (opcional)</label>
              <input type="text" value={rForm.descripcion} onChange={e => setRForm(f => ({ ...f, descripcion: e.target.value }))} />
            </div>
            {fError && <p className="error">{fError}</p>}
            <div className="form-actions">
              <button type="button" className="btn-secondary" onClick={cerrar}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Guardando...' : 'Registrar pago'}</button>
            </div>
          </form>
        </section>
      )}

      {/* Saldo con socios */}
      <section className="section" style={{ marginBottom: '1.25rem' }}>
        <p style={labelStyle}>Lo que pusieron los socios — tocá para filtrar</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
          {data.por_socio.map(p => {
            const color  = COLORES[p.socio];
            const activo = filtro === p.socio;
            return (
              <div key={p.socio} onClick={() => toggleFiltro(p.socio)} style={{
                cursor: 'pointer', borderRadius: '.75rem', padding: '.7rem 1rem',
                border: `2px solid ${activo ? color : 'var(--border)'}`,
                background: activo ? `${color}12` : 'transparent',
                display: 'flex', alignItems: 'center', gap: '.6rem',
              }}>
                <span style={{ width: '2rem', height: '2rem', borderRadius: '50%', background: color, color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>{p.socio.charAt(0)}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{p.socio}</div>
                  <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>Puso {fmtMix(p.puesto, p.puesto_usd)} · Devuelto {fmtMix(p.reintegrado, p.reintegrado_usd)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '.7rem', color: 'var(--muted)' }}>Pendiente</div>
                  <div style={{ fontWeight: 800, color: p.pendiente > 0 ? color : 'var(--muted)' }}>{fmtARS(p.pendiente)}</div>
                  {p.pendiente_usd !== 0 && <div style={{ fontWeight: 800, color: p.pendiente_usd > 0 ? color : 'var(--muted)' }}>{fmtUSD(p.pendiente_usd)}</div>}
                  {(p.pendiente > 0 || p.pendiente_usd > 0) && (
                    <button className="btn-secondary" style={{ fontSize: '.72rem', padding: '.2rem .55rem', marginTop: '.25rem' }}
                      onClick={e => { e.stopPropagation(); abrirReintegro(p.socio); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                      Pagar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Plata del club */}
      <section className="section" style={{ marginBottom: '1.25rem' }}>
        <div onClick={() => toggleFiltro('club')} style={{ cursor: 'pointer' }}>
          <p style={labelStyle}>Plata del club que salió {filtro === 'club' && <span style={{ color: COLORES.club }}>· filtrando</span>}</p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '.6rem' }}>
          {data.por_cuenta.map(c => (
            <div key={c.cuenta} style={{ border: '1px solid var(--border)', borderRadius: '.75rem', padding: '.6rem .7rem' }}>
              <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>{cuentaLabel(c.cuenta)}</div>
              <div style={{ fontWeight: 800 }}>{fmtARS(c.total)}</div>
              {c.total_usd > 0 && <div style={{ fontWeight: 800 }}>{fmtUSD(c.total_usd)}</div>}
              {(c.reintegros > 0 || c.reintegros_usd > 0) && <div style={{ fontSize: '.68rem', color: 'var(--muted)' }}>incl. {fmtMix(c.reintegros, c.reintegros_usd)} a socios</div>}
            </div>
          ))}
        </div>
        <p style={{ margin: '.6rem 0 0', fontSize: '.8rem', color: 'var(--muted)' }}>Total: {fmtMix(totalClub, totalClubUsd)}</p>
      </section>

      {/* Por concepto */}
      {data.por_categoria.length > 0 && (
        <section className="section" style={{ marginBottom: '1.25rem' }}>
          <p style={labelStyle}>Por concepto</p>
          {[...data.por_categoria].sort((a, b) => b.total - a.total).map(c => (
            <div key={c.categoria} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.88rem', padding: '.25rem 0' }}>
              <span>{cap(c.categoria)}</span><span style={{ fontWeight: 600 }}>{fmtMix(c.total, c.total_usd)}</span>
            </div>
          ))}
        </section>
      )}

      {/* Por empleado */}
      {data.por_empleado?.length > 0 && (
        <section className="section" style={{ marginBottom: '1.25rem' }}>
          <p style={labelStyle}>Empleados</p>
          {[...data.por_empleado].sort((a, b) => b.total - a.total).map(x => (
            <div key={x.empleado} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.88rem', padding: '.25rem 0' }}>
              <span>{x.empleado}</span><span style={{ fontWeight: 600 }}>{fmtMix(x.total, x.total_usd)}</span>
            </div>
          ))}
        </section>
      )}

      {/* Detalle */}
      <section className="section">
        <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <Chips options={[{ id: 'egresos', label: `Egresos (${egresosFiltrados.length})` }, { id: 'reintegros', label: `Pagos a socios (${reintegrosFiltrados.length})` }]}
            value={tab} onChange={v => { setTab(v); setPagina(1); }} />
          {filtro && (
            <button className="btn-secondary" style={{ fontSize: '.8rem', padding: '.3rem .7rem', marginLeft: 'auto' }}
              onClick={() => { setFiltro(null); setPagina(1); }}>
              Quitar filtro ({filtro === 'club' ? 'Club' : filtro})
            </button>
          )}
        </div>

        {visibles.length === 0 && <p className="empty">Sin registros.</p>}
        {visibles.length > 0 && (
          <ul className="transactions-list">
            {tab === 'egresos' ? visibles.map(g => {
              const quien = g.origen === 'club' ? `Club · ${cuentaLabel(g.cuenta)}` : g.socio;
              const color = COLORES[g.origen === 'club' ? 'club' : g.socio];
              return (
                <li key={g.id} className="transaction-item" style={{ borderLeftColor: color }}>
                  <div className="tx-left">
                    <span className="tx-desc">
                      <span className="historial-badge" style={{ background: color }}>{quien}</span>
                      {' '}<strong>{cap(g.categoria)}{g.empleado ? ` · ${g.empleado}` : ''}</strong>
                      {g.descripcion && <span style={{ color: 'var(--muted)' }}> · {g.descripcion}</span>}
                    </span>
                    <span className="tx-date">{fmtFecha(g.fecha)}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem' }}>
                    <div style={{ textAlign: 'right' }}>
                      {(g.monto > 0 || !(g.monto_usd > 0)) && <div className="tx-amount">{fmtARS(g.monto)}</div>}
                      {g.monto_usd > 0 && <div className="tx-amount" style={{ color: 'var(--green)' }}>{fmtUSD(g.monto_usd)}</div>}
                    </div>
                    <button onClick={() => handleEdit(g)} style={{ ...iconBtn, fontSize: '.95rem' }} title="Editar">✎</button>
                    <button onClick={() => borrarEgreso(g.id)} style={{ ...iconBtn, fontSize: '1.1rem' }} title="Eliminar">×</button>
                  </div>
                </li>
              );
            }) : visibles.map(r => (
              <li key={r.id} className="transaction-item" style={{ borderLeftColor: COLORES[r.socio] }}>
                <div className="tx-left">
                  <span className="tx-desc">
                    <span className="historial-badge" style={{ background: COLORES[r.socio] }}>{r.socio}</span>
                    {' '}Pago desde {cuentaLabel(r.cuenta)}
                    {r.descripcion && <span style={{ color: 'var(--muted)' }}> · {r.descripcion}</span>}
                  </span>
                  <span className="tx-date">{fmtFecha(r.fecha)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem' }}>
                  <div style={{ textAlign: 'right' }}>
                    {(r.monto > 0 || !(r.monto_usd > 0)) && <div className="tx-amount" style={{ color: 'var(--green)' }}>{fmtARS(r.monto)}</div>}
                    {r.monto_usd > 0 && <div className="tx-amount" style={{ color: 'var(--green)' }}>{fmtUSD(r.monto_usd)}</div>}
                  </div>
                  <button onClick={() => borrarReintegro(r.id)} style={{ ...iconBtn, fontSize: '1.1rem' }} title="Eliminar">×</button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {totalPaginas > 1 && (
          <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'center', marginTop: '1rem', alignItems: 'center' }}>
            <button className="btn-secondary" style={{ padding: '.3rem .8rem' }} disabled={paginaActual === 1} onClick={() => setPagina(p => p - 1)}>‹</button>
            <span style={{ fontSize: '.9rem', color: 'var(--muted)' }}>{paginaActual} / {totalPaginas}</span>
            <button className="btn-secondary" style={{ padding: '.3rem .8rem' }} disabled={paginaActual === totalPaginas} onClick={() => setPagina(p => p + 1)}>›</button>
          </div>
        )}
      </section>
    </div>
  );
}
