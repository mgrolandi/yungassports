import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getAlquiler } from '../api/egresos';
import { fmtARS, fmtMix, labelStyle } from '../utils/config';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MEDIOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', mp: 'MP', cuenta_corriente: 'Cta. cte.' };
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

export default function AlquilerCiclo() {
  const { token } = useAuth();
  const [data,  setData]  = useState(null);
  const [error, setError] = useState('');
  const [verJuntas, setVerJuntas] = useState(false);

  useEffect(() => {
    getAlquiler(token).then(setData).catch(err => setError(err.message));
  }, [token]);

  if (error) return <section className="section" style={{ marginBottom: '1.25rem' }}><p className="error">{error}</p></section>;
  if (!data) return null;

  const a = data.actual;
  const meta = data.ultimo_alquiler;
  const pct = meta > 0 ? Math.min(100, Math.round(a.juntado / meta * 100)) : null;

  return (
    <section className="section" style={{ marginBottom: '1.25rem' }}>
      <p style={labelStyle}>Alquiler · del {data.dia} al {data.dia} de cada mes</p>

      <div onClick={() => a.juntas.length && setVerJuntas(v => !v)} title={a.juntas.length ? 'Tocá para ver cada transferencia' : undefined}
        style={{ background: 'linear-gradient(135deg, #64748b 0%, #475569 100%)', borderRadius: '1rem', padding: '1rem', color: '#fff', marginBottom: '.75rem',
          cursor: a.juntas.length ? 'pointer' : 'default' }}>
        <p style={{ margin: '0 0 .3rem', fontSize: '.72rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>
          Juntando para el alquiler del {fMes(a.fin)}
        </p>
        <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800, lineHeight: 1.1 }}>{fmtARS(a.juntado)}</p>
        <p style={{ margin: '.3rem 0 0', fontSize: '.78rem', opacity: .9 }}>
          Desde el {fCorta(a.inicio)} hasta hoy ({fCorta(data.hoy)}) · {a.juntas.length} movimiento{a.juntas.length === 1 ? '' : 's'} con "cheque"
          {a.juntas.length > 0 && <span style={{ fontWeight: 700 }}> · {verJuntas ? 'ocultar detalle ▲' : 'ver detalle ▼'}</span>}
        </p>
        {pct != null && (
          <>
            <div style={{ height: '.5rem', background: 'rgba(255,255,255,.25)', borderRadius: '999px', marginTop: '.6rem', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: '#fff', borderRadius: '999px' }} />
            </div>
            <p style={{ margin: '.3rem 0 0', fontSize: '.75rem', opacity: .9 }}>
              {pct}% del último alquiler pagado ({fmtARS(meta)}){a.juntado < meta ? ` · faltan ${fmtARS(meta - a.juntado)}` : ''}
            </p>
          </>
        )}
        {a.pagado > 0 && (
          <p style={{ margin: '.4rem 0 0', fontSize: '.78rem' }}>Ya se pagó en este ciclo: {fmtMix(a.pagado, a.pagado_usd)}</p>
        )}
      </div>

      {a.juntas.length > 0 && (
        <details style={{ marginBottom: '.5rem' }} open={verJuntas} onToggle={e => setVerJuntas(e.currentTarget.open)}>
          <summary style={{ cursor: 'pointer', fontSize: '.85rem', fontWeight: 600 }}>Lo juntado en este ciclo ({a.juntas.length})</summary>
          <div style={{ fontSize: '.86rem', marginTop: '.3rem' }}>
            {a.juntas.map((m, i) => <Fila key={i} label={`${fCorta(m.fecha)} ${m.hora} · ${m.detalle}${extra(m) ? ` · ${extra(m)}` : ''}`} valor={fmtARS(m.monto)} />)}
          </div>
        </details>
      )}
      {a.pagos.length > 0 && (
        <details style={{ marginBottom: '.5rem' }}>
          <summary style={{ cursor: 'pointer', fontSize: '.85rem', fontWeight: 600 }}>Pagos de alquiler en este ciclo ({a.pagos.length})</summary>
          <div style={{ fontSize: '.86rem', marginTop: '.3rem' }}>
            {a.pagos.map((m, i) => <Fila key={i} label={`${fCorta(m.fecha)} ${m.hora} · ${m.detalle} · ${m.de}${extra(m) ? ` · ${extra(m)}` : ''}`} valor={fmtMix(m.monto, m.monto_usd || 0)} />)}
          </div>
        </details>
      )}

      {data.anteriores.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: '.85rem', fontWeight: 600 }}>Ciclos anteriores</summary>
          <div style={{ fontSize: '.86rem', marginTop: '.3rem' }}>
            <Fila label="Ciclo" valor="Juntado · Pagado" color="var(--muted)" />
            {data.anteriores.map(c => (
              <Fila key={c.inicio} label={`${fCorta(c.inicio)} al ${fCorta(diaAntes(c.fin))} (alquiler del ${fCorta(c.fin)})`}
                valor={`${fmtARS(c.juntado)} · ${fmtMix(c.pagado, c.pagado_usd)}`} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
