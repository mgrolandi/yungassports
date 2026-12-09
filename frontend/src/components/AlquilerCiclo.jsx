import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getAlquiler, getAlquilerPeriodo } from '../api/egresos';
import { fmtARS, fmtMix, labelStyle } from '../utils/config';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MEDIOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', mp: 'MP', cheque: 'Cheque', cuenta_corriente: 'Cta. cte.' };
// "Transferencia · cargó Encargado"
const extra = m => [MEDIOS[m.medio] || m.medio, m.usuario && `cargó ${m.usuario}`].filter(Boolean).join(' · ');
const fCorta = f => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;
const fMes   = f => `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]}`;
// El ciclo termina el día anterior a "fin"
const diaAntes = f => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function Fila({ label, valor, color }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', padding: '.15rem 0', color }}>
      <span>{label}</span><span style={{ whiteSpace: 'nowrap' }}>{valor}</span>
    </div>
  );
}

export function useAlquiler(token) {
  const [data,  setData]  = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getAlquiler(token).then(setData).catch(err => setError(err.message));
  }, [token]);
  return { data, error };
}

// Globo chico para la grilla de la caja diaria
export function AlquilerTarjeta({ data, abierto, onClick }) {
  const a = data.actual;
  const meta = data.ultimo_alquiler;
  const pct = meta > 0 ? Math.min(100, Math.round(a.juntado / meta * 100)) : null;
  return (
    <div onClick={onClick} title="Tocá para ver el detalle"
      style={{ background: 'linear-gradient(135deg, #64748b 0%, #475569 100%)', borderRadius: '1rem', padding: '1rem', color: '#fff', cursor: 'pointer' }}>
      <p style={{ margin: '0 0 .3rem', fontSize: '.7rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>
        Alquiler del {fMes(a.fin)}
      </p>
      <p style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, lineHeight: 1.1 }}>{fmtARS(a.juntado)}</p>
      <p style={{ margin: '.3rem 0 0', fontSize: '.75rem', opacity: .9 }}>
        Juntado desde el {fCorta(a.inicio)}{pct != null ? ` · ${pct}%` : ''} · {abierto ? '▲' : '▼'}
      </p>
    </div>
  );
}

// Período cargado a mano: total de ingresos anotados como cheque entre dos fechas
function BuscarPeriodo() {
  const { token } = useAuth();
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [res,   setRes]   = useState(null);
  const [error, setError] = useState('');
  const [buscando, setBuscando] = useState(false);
  async function buscar(e) {
    e.preventDefault();
    setError(''); setBuscando(true);
    try { setRes(await getAlquilerPeriodo(token, desde, hasta)); }
    catch (err) { setError(err.message); setRes(null); }
    finally { setBuscando(false); }
  }
  return (
    <details style={{ marginTop: '.5rem' }} open>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Buscar por período</summary>
      <form onSubmit={buscar} style={{ display: 'flex', gap: '.4rem', alignItems: 'end', flexWrap: 'wrap', marginTop: '.4rem' }}>
        <label style={{ fontSize: '.78rem', color: 'var(--muted)' }}>Desde<br /><input type="date" value={desde} onChange={e => setDesde(e.target.value)} required /></label>
        <label style={{ fontSize: '.78rem', color: 'var(--muted)' }}>Hasta<br /><input type="date" value={hasta} onChange={e => setHasta(e.target.value)} required /></label>
        <button className="btn-secondary" disabled={buscando}>{buscando ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {res && (
        <div style={{ marginTop: '.5rem' }}>
          <Fila label={<b>Cobrado con cheque del {fCorta(res.desde)} al {fCorta(res.hasta)}</b>} valor={<b>{fmtARS(res.total)}</b>} />
          {res.cheques.map((m, i) => <Fila key={i} label={`${fCorta(m.fecha)} ${m.hora} · ${m.detalle}${extra(m) ? ` · ${extra(m)}` : ''}`} valor={fmtARS(m.monto)} />)}
          {!res.cheques.length && <p style={{ margin: '.3rem 0 0', color: 'var(--muted)' }}>No hay ingresos con cheque en ese período.</p>}
        </div>
      )}
    </details>
  );
}

export function AlquilerDetalle({ data }) {
  const a = data.actual;
  const meta = data.ultimo_alquiler;
  const pct = meta > 0 ? Math.min(100, Math.round(a.juntado / meta * 100)) : null;
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: '.75rem', padding: '.75rem', marginBottom: '.9rem', fontSize: '.86rem' }}>
      <p style={{ ...labelStyle, marginTop: 0 }}>Alquiler · del {data.dia} de un mes al {data.dia - 1} del siguiente</p>
      <p style={{ margin: '0 0 .4rem' }}>
        Juntando para el alquiler del {fMes(a.fin)}: <b>{fmtARS(a.juntado)}</b> · del {fCorta(a.inicio)} a hoy ({fCorta(data.hoy)}) · {a.juntas.length} cobro{a.juntas.length === 1 ? '' : 's'} con cheque
      </p>
      {pct != null && (
        <>
          <div style={{ height: '.45rem', background: 'var(--border)', borderRadius: '999px', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: '#64748b', borderRadius: '999px' }} />
          </div>
          <p style={{ margin: '.3rem 0 .4rem', color: 'var(--muted)' }}>
            {pct}% del último alquiler pagado ({fmtARS(meta)}){a.juntado < meta ? ` · faltan ${fmtARS(meta - a.juntado)}` : ''}
          </p>
        </>
      )}
      {a.pagado > 0 && <p style={{ margin: '0 0 .4rem' }}>Ya se pagó en este ciclo: {fmtMix(a.pagado, a.pagado_usd)}</p>}

      {a.juntas.length > 0 && (
        <details style={{ marginBottom: '.5rem' }} open>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Lo juntado en este ciclo ({a.juntas.length})</summary>
          <div style={{ marginTop: '.3rem' }}>
            {a.juntas.map((m, i) => <Fila key={i} label={`${fCorta(m.fecha)} ${m.hora} · ${m.detalle} · ${m.de}${extra(m) ? ` · ${extra(m)}` : ''}`} valor={fmtARS(m.monto)} />)}
          </div>
        </details>
      )}
      {a.pagos.length > 0 && (
        <details style={{ marginBottom: '.5rem' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Pagos de alquiler en este ciclo ({a.pagos.length})</summary>
          <div style={{ marginTop: '.3rem' }}>
            {a.pagos.map((m, i) => <Fila key={i} label={`${fCorta(m.fecha)} ${m.hora} · ${m.detalle} · ${m.de}${extra(m) ? ` · ${extra(m)}` : ''}`} valor={fmtMix(m.monto, m.monto_usd || 0)} />)}
          </div>
        </details>
      )}
      {data.anteriores.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Ciclos anteriores</summary>
          <div style={{ marginTop: '.3rem' }}>
            <Fila label="Ciclo" valor="Juntado · Pagado" color="var(--muted)" />
            {data.anteriores.map(c => (
              <Fila key={c.inicio} label={`${fCorta(c.inicio)} al ${fCorta(diaAntes(c.fin))} (alquiler del ${fCorta(c.fin)})`}
                valor={`${fmtARS(c.juntado)} · ${fmtMix(c.pagado, c.pagado_usd)}`} />
            ))}
          </div>
        </details>
      )}
      <BuscarPeriodo />
    </div>
  );
}
