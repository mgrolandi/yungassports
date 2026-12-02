import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  getMensuales, setMontoServicio, pagarMensual, despagarMensual, createPlanCuotas, deletePlanCuotas,
} from '../api/egresos';
import {
  CATEGORIAS, CUENTAS, SOCIOS, COLORES, fmtMix, fmtFecha, todayStr, cap, cuentaLabel, Chips, labelStyle, iconBtn,
} from '../utils/config';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const CATEGORIAS_CUOTAS = CATEGORIAS.filter(c => c !== 'empleados');

const mesActual = () => todayStr().slice(0, 7);
const moverMes  = (m, d) => { const [y, mm] = m.split('-').map(Number); const t = new Date(y, mm - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
const mesLargo  = m => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const mesCorto  = m => `${MESES_CORTOS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const keyDe     = r => r.id || `${r.servicio}-${r.mes}`;
const PLAN_INIT = () => ({ descripcion: '', categoria: 'compras', moneda: 'ARS', monto_total: '', cantidad: '', primer_mes: mesActual() });

export default function GastosMes({ refresh, onChange }) {
  const { token } = useAuth();
  const [mes,     setMes]     = useState(mesActual());
  const [data,    setData]    = useState(null);
  const [error,   setError]   = useState('');
  const [tick,    setTick]    = useState(0);
  const [montos,  setMontos]  = useState({});   // montos tipeados de servicios (por key)
  const [pagando, setPagando] = useState(null); // { row, fecha, monto, monto_usd, origen, cuenta, socio }
  const [plan,    setPlan]    = useState(null); // form compra en cuotas
  const [verPlanes, setVerPlanes] = useState(false);
  const [saving,  setSaving]  = useState(false);
  const [fError,  setFError]  = useState('');

  useEffect(() => {
    getMensuales(token, mes)
      .then(d => { setData(d); setMontos({}); setError(''); })
      .catch(err => setError(err.message));
  }, [token, mes, tick, refresh]);

  const recargar = () => { setTick(t => t + 1); onChange?.(); };

  async function guardarMonto(row) {
    const key = keyDe(row);
    if (montos[key] === undefined) return;
    const monto = Number(montos[key]) || 0;
    if (monto === row.monto) return;
    try {
      await setMontoServicio(token, { servicio: row.servicio, mes: row.mes, monto, monto_usd: row.monto_usd || 0 });
      setTick(t => t + 1);
    } catch (err) { alert(err.message); }
  }

  function abrirPago(row) {
    const tipeado = montos[keyDe(row)];
    const monto   = tipeado !== undefined ? Number(tipeado) || 0 : row.monto || (row.sugerido?.monto ?? 0);
    const usd     = row.monto_usd || 0;
    setPagando({
      row, fecha: todayStr(),
      monto: monto > 0 ? String(monto) : '', monto_usd: usd > 0 ? String(usd) : '',
      origen: 'club', cuenta: 'efectivo', socio: SOCIOS[0],
    });
    setFError('');
  }

  async function confirmarPago(e) {
    e.preventDefault();
    const p = pagando;
    const monto = Number(p.monto) || 0, monto_usd = Number(p.monto_usd) || 0;
    if (monto <= 0 && monto_usd <= 0) { setFError('Ingresá el monto'); return; }
    setSaving(true); setFError('');
    try {
      await pagarMensual(token, {
        ...(p.row.tipo === 'cuota' ? { id: p.row.id } : { servicio: p.row.servicio, mes: p.row.mes }),
        fecha: p.fecha, monto, monto_usd, origen: p.origen, cuenta: p.cuenta, socio: p.socio,
      });
      setPagando(null); recargar();
    } catch (err) { setFError(err.message); }
    finally { setSaving(false); }
  }

  async function deshacer(row) {
    if (!confirm('¿Desmarcar el pago? Se borra el egreso que se había cargado.')) return;
    try { await despagarMensual(token, row.id); recargar(); } catch (err) { alert(err.message); }
  }

  async function guardarPlan(e) {
    e.preventDefault();
    if (!plan.descripcion.trim()) { setFError('Ingresá una descripción'); return; }
    if (!(Number(plan.monto_total) > 0)) { setFError('Ingresá el monto total'); return; }
    const n = Number(plan.cantidad);
    if (!Number.isInteger(n) || n < 1) { setFError('Ingresá la cantidad de cuotas'); return; }
    setSaving(true); setFError('');
    try {
      await createPlanCuotas(token, { ...plan, monto_total: Number(plan.monto_total), cantidad: n });
      setPlan(null); setTick(t => t + 1);
    } catch (err) { setFError(err.message); }
    finally { setSaving(false); }
  }

  async function borrarPlan(p) {
    if (!confirm(`¿Borrar "${p.descripcion}"? Las cuotas pendientes desaparecen; las ya pagadas quedan como egresos.`)) return;
    try { await deletePlanCuotas(token, p.id); setTick(t => t + 1); } catch (err) { alert(err.message); }
  }

  if (error) return <p className="error">{error}</p>;
  if (!data) return null;

  function quienPago(r) {
    return r.pago_origen === 'club' ? `Club ${cuentaLabel(r.pago_cuenta)}` : r.pago_socio;
  }

  // Se llama como función (no como <Componente/>) para no remontar el input al tipear
  function renglon(r, conMes = false) {
    const pagado  = Boolean(r.egreso_id);
    const titulo  = r.tipo === 'servicio' ? r.nombre : `${r.plan_descripcion} ${r.nro}/${r.plan_cantidad}`;
    const key     = keyDe(r);
    const abierto = pagando && keyDe(pagando.row) === key;
    return (
      <li key={key} style={{ borderBottom: '1px solid var(--border)', padding: '.55rem 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem' }}>
          <div style={{ flex: 1, minWidth: 0, opacity: pagado ? .55 : 1 }}>
            <div style={{ fontWeight: 600, textDecoration: pagado ? 'line-through' : 'none' }}>
              {titulo}{conMes && <span style={{ color: '#e11d48', fontWeight: 500, fontSize: '.8rem' }}> · {mesCorto(r.mes)}</span>}
            </div>
            {pagado && (
              <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>
                ✓ Pagado {fmtFecha(r.pago_fecha)} · {quienPago(r)}
              </div>
            )}
          </div>

          {r.tipo === 'servicio' && !pagado ? (
            <input type="number" min="0" step="0.01" inputMode="decimal"
              style={{ width: '7.5rem', textAlign: 'right' }}
              placeholder={r.sugerido?.monto ? `${Math.round(r.sugerido.monto)}` : '$ monto'}
              value={montos[key] ?? (r.monto > 0 ? r.monto : '')}
              onChange={e => setMontos(m => ({ ...m, [key]: e.target.value }))}
              onBlur={() => guardarMonto(r)} />
          ) : (
            <span style={{ fontWeight: 700, textDecoration: pagado ? 'line-through' : 'none', opacity: pagado ? .55 : 1 }}>
              {fmtMix(r.monto, r.monto_usd)}
            </span>
          )}

          {pagado ? (
            <button onClick={() => deshacer(r)} style={{ ...iconBtn, fontSize: '.8rem' }} title="Desmarcar pago">↺</button>
          ) : (
            <button className="btn-primary" style={{ fontSize: '.78rem', padding: '.3rem .7rem' }}
              onClick={() => abierto ? setPagando(null) : abrirPago(r)}>{abierto ? 'Cerrar' : 'Pagar'}</button>
          )}
        </div>

        {abierto && (
          <form className="tx-form" onSubmit={confirmarPago} style={{ marginTop: '.6rem' }}>
            <div className="form-row">
              <label>Fecha de pago</label>
              <input type="date" value={pagando.fecha} onChange={e => setPagando(p => ({ ...p, fecha: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>$ Pesos</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={pagando.monto}
                onChange={e => setPagando(p => ({ ...p, monto: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>USD</label>
              <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={pagando.monto_usd}
                onChange={e => setPagando(p => ({ ...p, monto_usd: e.target.value }))} />
            </div>
            <div className="form-row">
              <label>¿Quién paga?</label>
              <Chips options={[{ id: 'club', label: 'Plata del club' }, { id: 'socio', label: 'Un socio' }]}
                value={pagando.origen} onChange={v => setPagando(p => ({ ...p, origen: v }))} />
            </div>
            {pagando.origen === 'club' ? (
              <div className="form-row">
                <label>Cuenta del club</label>
                <Chips options={CUENTAS} value={pagando.cuenta} onChange={v => setPagando(p => ({ ...p, cuenta: v }))} />
              </div>
            ) : (
              <div className="form-row">
                <label>Socio</label>
                <Chips options={SOCIOS} value={pagando.socio} onChange={v => setPagando(p => ({ ...p, socio: v }))} />
              </div>
            )}
            {fError && <p className="error">{fError}</p>}
            <div className="form-actions">
              <button type="button" className="btn-secondary" onClick={() => setPagando(null)}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Guardando...' : 'Marcar pagado'}</button>
            </div>
          </form>
        )}
      </li>
    );
  }

  const filas      = [...data.servicios, ...data.cuotas];
  const pendientes = filas.filter(r => !r.egreso_id);
  const cuotaPlan  = plan && Number(plan.monto_total) > 0 && Number(plan.cantidad) > 0
    ? Number(plan.monto_total) / Number(plan.cantidad) : null;

  return (
    <section className="section" style={{ marginBottom: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.5rem' }}>
        <p style={{ ...labelStyle, margin: 0 }}>Gastos del mes</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
          <button className="btn-secondary" style={{ padding: '.2rem .6rem' }} onClick={() => { setMes(m => moverMes(m, -1)); setPagando(null); }}>‹</button>
          <span style={{ fontWeight: 700, minWidth: '8.5rem', textAlign: 'center' }}>{mesLargo(mes)}</span>
          <button className="btn-secondary" style={{ padding: '.2rem .6rem' }} onClick={() => { setMes(m => moverMes(m, 1)); setPagando(null); }}>›</button>
        </div>
      </div>
      <p style={{ margin: '0 0 .5rem', fontSize: '.8rem', color: 'var(--muted)' }}>
        {pendientes.length === 0 ? 'Todo pagado este mes ✓' : `${pendientes.length} pendiente${pendientes.length > 1 ? 's' : ''}`}
      </p>

      {data.atrasados.length > 0 && (
        <>
          <p style={{ margin: '.75rem 0 .25rem', fontSize: '.75rem', fontWeight: 700, color: '#e11d48', textTransform: 'uppercase' }}>
            Pendientes de meses anteriores
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {data.atrasados.map(r => renglon(r, true))}
          </ul>
        </>
      )}

      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {filas.map(r => renglon(r))}
      </ul>

      <div style={{ display: 'flex', gap: '.6rem', marginTop: '.9rem', flexWrap: 'wrap' }}>
        {!plan && <button className="btn-secondary" onClick={() => { setPlan(PLAN_INIT()); setFError(''); }}>+ Compra en cuotas</button>}
        {data.planes.length > 0 && (
          <button className="btn-secondary" onClick={() => setVerPlanes(v => !v)}>
            {verPlanes ? 'Ocultar cuotas' : `Ver compras en cuotas (${data.planes.length})`}
          </button>
        )}
      </div>

      {plan && (
        <form className="tx-form" onSubmit={guardarPlan} style={{ marginTop: '.9rem' }}>
          <h3>Nueva compra en cuotas</h3>
          <div className="form-row">
            <label>Descripción</label>
            <input type="text" placeholder="Ej: Cortadora de césped" value={plan.descripcion}
              onChange={e => setPlan(p => ({ ...p, descripcion: e.target.value }))} />
          </div>
          <div className="form-row">
            <label>Concepto</label>
            <select value={plan.categoria} onChange={e => setPlan(p => ({ ...p, categoria: e.target.value }))}>
              {CATEGORIAS_CUOTAS.map(c => <option key={c} value={c}>{cap(c)}</option>)}
            </select>
          </div>
          <div className="form-row">
            <label>Moneda</label>
            <Chips options={[{ id: 'ARS', label: '$ Pesos' }, { id: 'USD', label: 'USD' }]}
              value={plan.moneda} onChange={v => setPlan(p => ({ ...p, moneda: v }))} />
          </div>
          <div className="form-row">
            <label>Monto total</label>
            <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={plan.monto_total}
              onChange={e => setPlan(p => ({ ...p, monto_total: e.target.value }))} />
          </div>
          <div className="form-row">
            <label>Cantidad de cuotas</label>
            <input type="number" min="1" max="120" step="1" inputMode="numeric" placeholder="Ej: 6" value={plan.cantidad}
              onChange={e => setPlan(p => ({ ...p, cantidad: e.target.value }))} />
          </div>
          <div className="form-row">
            <label>Mes de la primera cuota</label>
            <input type="month" value={plan.primer_mes} onChange={e => setPlan(p => ({ ...p, primer_mes: e.target.value }))} />
          </div>
          {cuotaPlan && (
            <p style={{ margin: 0, fontSize: '.85rem', color: 'var(--muted)' }}>
              {plan.cantidad} cuotas de {plan.moneda === 'USD' ? fmtMix(0, cuotaPlan) : fmtMix(cuotaPlan, 0)}
            </p>
          )}
          {fError && <p className="error">{fError}</p>}
          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={() => setPlan(null)}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Guardando...' : 'Guardar'}</button>
          </div>
        </form>
      )}

      {verPlanes && data.planes.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '.9rem 0 0', padding: 0 }}>
          {data.planes.map(p => (
            <li key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', padding: '.45rem 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{p.descripcion}</div>
                <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>
                  {cap(p.categoria)} · {p.pagadas}/{p.cantidad} pagadas · desde {mesCorto(p.primer_mes)}
                </div>
              </div>
              <span style={{ fontWeight: 700, color: p.pagadas === p.cantidad ? '#10b981' : 'inherit' }}>
                {p.moneda === 'USD' ? fmtMix(0, p.monto_total) : fmtMix(p.monto_total, 0)}
              </span>
              <button onClick={() => borrarPlan(p)} style={{ ...iconBtn, fontSize: '1.1rem' }} title="Borrar">×</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
