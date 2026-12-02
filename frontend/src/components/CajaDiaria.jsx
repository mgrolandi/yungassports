import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getCajaDiaria, actualizarCajaDiaria } from '../api/egresos';
import { fmtARS, fmtMix, todayStr, cap, labelStyle } from '../utils/config';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS  = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const TURNOS = { morning: 'Mañana', afternoon: 'Tarde', night: 'Noche' };
const CAT_EGRESO = { alquiler: 'Alquiler', sueldos: 'Sueldo', gastos: 'Gasto', mercaderia: 'Mercadería', retiros: 'Retiro socios', ajuste: 'Ajuste' };

const mesActual = () => todayStr().slice(0, 7);
const moverMes  = (m, d) => { const [y, mm] = m.split('-').map(Number); const t = new Date(y, mm - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
const mesLargo  = m => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const diaLargo  = f => { const d = new Date(f + 'T12:00:00'); return `${cap(DIAS[d.getDay()])} ${d.getDate()}`; };
const hora      = iso => iso ? new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
const fmtHoras  = h => `${String(h).replace('.', ',')} h`;
const MEDIOS    = { efectivo: 'Efectivo', transferencia: 'Transferencia', mp: 'MP', cuenta_corriente: 'Cta. cte.' };

function Fila({ label, valor, fuerte, color, sangria }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', padding: '.15rem 0 .15rem', paddingLeft: sangria ? '1rem' : 0, fontWeight: fuerte ? 700 : 400, color }}>
      <span>{label}</span><span style={{ whiteSpace: 'nowrap' }}>{valor}</span>
    </div>
  );
}

function Tarjeta({ titulo, valor, sub, fondo }) {
  return (
    <div style={{ background: fondo, borderRadius: '1rem', padding: '1rem', color: '#fff' }}>
      <p style={{ margin: '0 0 .3rem', fontSize: '.7rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>{titulo}</p>
      <p style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, lineHeight: 1.1 }}>{valor}</p>
      {sub && <p style={{ margin: '.3rem 0 0', fontSize: '.75rem', opacity: .9 }}>{sub}</p>}
    </div>
  );
}

function Detalle({ d }) {
  const c = d.caja;
  const v = c?.vendido;
  const sub = { margin: '.75rem 0 .3rem', fontSize: '.72rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 };
  return (
    <div style={{ padding: '.4rem 0 .8rem', fontSize: '.88rem' }}>
      {v && (<>
        <p style={sub}>Lo vendido</p>
        <Fila label={`Canchas · ${v.turnos} turnos · ${fmtHoras(v.horas)}`} valor={fmtARS(v.canchas)} fuerte />
        {v.por_cancha.map(pc => (
          <Fila key={pc.cancha} sangria label={`${pc.cancha} · ${pc.turnos} turno${pc.turnos === 1 ? '' : 's'} · ${fmtHoras(pc.horas)}`} valor={fmtARS(pc.monto)} color="var(--muted)" />
        ))}
        {v.descuentos !== 0 && <Fila sangria label="Incluye descuentos" valor={fmtARS(v.descuentos)} color="var(--muted)" />}
        <Fila label="Cantina" valor={fmtARS(v.cantina)} fuerte />
        {v.accesorios !== 0 && <Fila label="Accesorios (pelotas, grips…)" valor={fmtARS(v.accesorios)} fuerte />}
        {v.clases !== 0 && <Fila label="Clases" valor={fmtARS(v.clases)} fuerte />}
        {v.productos.length > 0 && (
          <details style={{ margin: '.2rem 0' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--muted)', fontSize: '.82rem' }}>Ver productos vendidos ({v.productos.length})</summary>
            {v.productos.map(p => (
              <Fila key={`${p.cat}${p.concepto}`} label={`${p.cantidad} × ${p.concepto}`} valor={fmtARS(p.monto)} color="var(--muted)" />
            ))}
          </details>
        )}
        {v.compras_mercaderia > 0 && <Fila label="Compras de mercadería (no se resta de la cantina)" valor={fmtARS(v.compras_mercaderia)} color="var(--muted)" />}
      </>)}

      {c && (<>
        <p style={sub}>Cobrado en la caja</p>
        <Fila label="Efectivo" valor={fmtARS(c.ingresos.efectivo)} />
        <Fila label="Transferencia" valor={fmtARS(c.ingresos.transferencia)} />
        <Fila label="Mercado Pago" valor={fmtARS(c.ingresos.mp)} />
        {c.ingresos.cuenta_corriente > 0 && <Fila label="Cuenta corriente (no cobrado)" valor={fmtARS(c.ingresos.cuenta_corriente)} />}
        <Fila label="Total cobrado" valor={fmtARS(c.ingresos.total)} fuerte />
        {c.ingresos_detalle?.length > 0 && (
          <details style={{ margin: '.2rem 0' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--muted)', fontSize: '.82rem' }}>Ver cada cobro ({c.ingresos_detalle.length})</summary>
            {c.ingresos_detalle.map((i, n) => (
              <Fila key={n} color="var(--muted)"
                label={`${i.hora} · ${i.concepto}${i.jugador ? ` / ${i.jugador}` : ''} · ${MEDIOS[i.medio] || i.medio}${i.cat === 'ajuste' ? ' · ajuste, no se cuenta' : i.cat === 'caja' ? ' · apertura de caja, no se cuenta' : ''}`}
                valor={fmtARS(i.monto)} />
            ))}
          </details>
        )}

        {(c.egresos_detalle.length > 0) && (<>
          <p style={sub}>Egresos de la caja</p>
          {c.egresos_detalle.map((e, i) => (
            <Fila key={i} label={`${e.hora} · ${e.concepto}${e.comentario ? ` (${e.comentario})` : ''} · ${CAT_EGRESO[e.cat] || e.cat}`} valor={fmtARS(-e.monto)} />
          ))}
        </>)}

        {c.cierres_sin_arqueo?.length > 0 && (<>
          <p style={sub}>Cierre y apertura de caja (antes de los arqueos, no se cuentan)</p>
          {c.cierres_sin_arqueo.map((x, i) => (
            <Fila key={i} color="var(--muted)"
              label={`${x.hora} · ${x.concepto}${x.comentario ? ` (${x.comentario})` : ''} · ${x.monto < 0 ? 'sacó' : 'puso'}`}
              valor={fmtARS(Math.abs(x.monto))} />
          ))}
        </>)}
      </>)}

      {d.fuera_caja.length > 0 && (<>
        <p style={sub}>Egresos fuera de caja</p>
        {d.fuera_caja.map(e => (
          <Fila key={e.id}
            label={`${cap(e.categoria)}${e.empleado ? ` · ${e.empleado}` : ''}${e.descripcion ? ` · ${e.descripcion}` : ''} · ${e.origen === 'club' ? `club (${e.cuenta})` : e.socio}${e.no_es_gasto ? ' · aporte de socio, no se cuenta' : ''}`}
            valor={fmtMix(e.monto, e.monto_usd)} color={e.no_es_gasto ? 'var(--muted)' : undefined} />
        ))}
      </>)}

      {c?.arqueos.length > 0 && (<>
        <p style={sub}>Arqueos de caja (efectivo)</p>
        {c.arqueos.map(a => {
          const dif = a.diferencia || 0;
          const salto = a.cierre_anterior != null && a.cierre_anterior !== a.inicial;
          return (
            <div key={a.codigo} style={{ borderBottom: '1px dashed var(--border)', padding: '.3rem 0' }}>
              <div style={{ fontWeight: 600 }}>
                {TURNOS[a.turno] || a.turno} · {a.responsable} · {a.apertura}–{a.cierre || 'abierto'}
              </div>
              <div style={{ color: 'var(--muted)', fontSize: '.8rem' }}>
                Inicial {fmtARS(a.inicial)} + ingresos {fmtARS(a.ingresos)} − egresos {fmtARS(a.egresos)} − retiros {fmtARS(a.retiros)} = {fmtARS(a.teorico)}
              </div>
              {a.contado != null && (
                <div style={{ fontSize: '.85rem' }}>
                  Contado {fmtARS(a.contado)}{' '}
                  <span style={{ fontWeight: 700, color: dif === 0 ? '#10b981' : '#e11d48' }}>
                    {dif === 0 ? '✓ sin diferencia' : `${dif > 0 ? 'sobraron' : 'faltaron'} ${fmtARS(Math.abs(dif))}`}
                  </span>
                </div>
              )}
              {salto && (
                <div style={{ fontSize: '.8rem', color: '#e11d48' }}>
                  Abrió con {fmtARS(a.inicial)} pero el turno anterior cerró con {fmtARS(a.cierre_anterior)}
                </div>
              )}
              {(a.nota_apertura || a.nota_cierre) && (
                <div style={{ fontSize: '.8rem', fontStyle: 'italic' }}>{[a.nota_apertura, a.nota_cierre].filter(Boolean).join(' · ')}</div>
              )}
            </div>
          );
        })}
      </>)}

      {c?.notas.length > 0 && (<>
        <p style={sub}>Notas del encargado</p>
        {c.notas.map((n, i) => (
          <div key={i} style={{ fontSize: '.85rem', padding: '.1rem 0' }}>
            <b>{n.hora}</b> {n.concepto}{n.jugador ? ` / ${n.jugador}` : ''}: “{n.comentario}” ({fmtARS(n.monto)})
          </div>
        ))}
      </>)}
    </div>
  );
}

export default function CajaDiaria() {
  const { token } = useAuth();
  const [mes,     setMes]     = useState(mesActual());
  const [data,    setData]    = useState(null);
  const [error,   setError]   = useState('');
  const [tick,    setTick]    = useState(0);
  const [abierto, setAbierto] = useState(null);
  const [trayendo, setTrayendo] = useState(false);

  useEffect(() => {
    getCajaDiaria(token, mes)
      .then(d => { setData(d); setError(''); })
      .catch(err => setError(err.message));
  }, [token, mes, tick]);

  async function actualizar() {
    setTrayendo(true);
    try { await actualizarCajaDiaria(token); setTick(t => t + 1); }
    catch (err) { alert(err.message); }
    finally { setTrayendo(false); }
  }

  const t = data?.totales;
  return (
    <section className="section" style={{ marginBottom: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.75rem', gap: '.5rem', flexWrap: 'wrap' }}>
        <p style={{ ...labelStyle, margin: 0 }}>Caja diaria</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
          <button className="btn-secondary" style={{ padding: '.2rem .6rem' }} onClick={() => { setMes(m => moverMes(m, -1)); setAbierto(null); }}>‹</button>
          <span style={{ fontWeight: 700, minWidth: '8.5rem', textAlign: 'center' }}>{mesLargo(mes)}</span>
          <button className="btn-secondary" style={{ padding: '.2rem .6rem' }} onClick={() => { setMes(m => moverMes(m, 1)); setAbierto(null); }}>›</button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p style={{ color: 'var(--muted)' }}>Cargando…</p>}

      {data && (<>
        {!data.configurado && (
          <p style={{ color: '#e11d48', fontSize: '.85rem' }}>
            Falta configurar el usuario de ATC en el servidor (ATC_EMAIL y ATC_CLAVE), por eso no se trae la caja.
          </p>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(9.5rem, 1fr))', gap: '.6rem', marginBottom: '.9rem' }}>
          <Tarjeta titulo="Cobrado en caja" valor={fmtARS(t.cobrado)} sub={`Prom. diario ${fmtARS(t.promedio_diario)}`}
            fondo="linear-gradient(135deg, #10b981 0%, #059669 100%)" />
          <Tarjeta titulo="Canchas" valor={fmtARS(t.canchas)} sub={`${t.turnos} turnos · ${fmtHoras(t.horas)}`}
            fondo="linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)" />
          <Tarjeta titulo="Cantina" valor={fmtARS(t.cantina + t.accesorios)}
            sub={t.accesorios ? `Incluye accesorios ${fmtARS(t.accesorios)}` : null}
            fondo="linear-gradient(135deg, #a855f7 0%, #9333ea 100%)" />
          <Tarjeta titulo="Egresos de caja" valor={fmtARS(t.egresos_caja)} sub={t.retiros ? `+ retiros ${fmtARS(t.retiros)}` : null}
            fondo="linear-gradient(135deg, #f59e0b 0%, #d97706 100%)" />
          <Tarjeta titulo="Egresos fuera de caja" valor={fmtMix(t.fuera_caja, t.fuera_caja_usd)}
            fondo="linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)" />
          <Tarjeta titulo="Alquiler" valor={fmtMix(t.alquiler, t.alquiler_usd)}
            sub={data.alquiler.length ? `${data.alquiler.length} pago${data.alquiler.length === 1 ? '' : 's'} · cheque, alquiler, Néstor` : 'Sin pagos este mes'}
            fondo="linear-gradient(135deg, #64748b 0%, #475569 100%)" />
          <Tarjeta titulo="Resultado del mes" valor={fmtARS(t.resultado)}
            sub={t.diferencias_caja ? `Diferencias de caja ${fmtARS(t.diferencias_caja)}` : 'Sin diferencias de caja'}
            fondo="linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)" />
        </div>

        {data.alquiler.length > 0 && (
          <details style={{ margin: '-.3rem 0 .9rem' }}>
            <summary style={{ cursor: 'pointer', fontSize: '.85rem', fontWeight: 600 }}>
              Alquiler del mes: {fmtMix(t.alquiler, t.alquiler_usd)} ({data.alquiler.length} pago{data.alquiler.length === 1 ? '' : 's'})
            </summary>
            <div style={{ fontSize: '.88rem', marginTop: '.3rem' }}>
              {data.alquiler.map((a, i) => (
                <Fila key={i} label={`${diaLargo(a.fecha)}${a.hora ? ` ${a.hora}` : ''} · ${a.detalle} · ${a.de}`} valor={fmtMix(a.monto, a.monto_usd)} />
              ))}
            </div>
          </details>
        )}

        {data.dias.length === 0 && <p style={{ color: 'var(--muted)' }}>No hay movimientos en este mes.</p>}

        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {data.dias.map(d => {
            const c = d.caja;
            const dif = c?.diferencias_caja || 0;
            const open = abierto === d.fecha;
            return (
              <li key={d.fecha} style={{ borderBottom: '1px solid var(--border)' }}>
                <button onClick={() => setAbierto(open ? null : d.fecha)}
                  style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', padding: '.6rem 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '.5rem' }}>
                    <span style={{ fontWeight: 700 }}>
                      {diaLargo(d.fecha)}{c?.en_curso && <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: '.8rem' }}> · en curso</span>}
                    </span>
                    <span style={{ fontWeight: 700, color: d.resultado_total < 0 ? '#e11d48' : '#10b981' }}>{fmtARS(d.resultado_total)}</span>
                  </div>
                  <div style={{ fontSize: '.82rem', color: 'var(--muted)', display: 'flex', flexWrap: 'wrap', gap: '.2rem .9rem', marginTop: '.15rem' }}>
                    <span>Cobrado {fmtARS(c?.ingresos.total ?? 0)}</span>
                    {c?.vendido && <span>Canchas {fmtARS(c.vendido.canchas)} · Cantina {fmtARS(c.vendido.cantina + c.vendido.accesorios)}</span>}
                    <span>Egresos {fmtARS((c?.egresos.total ?? 0) + d.fuera_total)}</span>
                    {dif !== 0 && <span style={{ color: '#e11d48', fontWeight: 600 }}>Diferencia {fmtARS(dif)}</span>}
                    {c?.notas.length > 0 && <span>📝 {c.notas.length}</span>}
                  </div>
                  {c?.arqueos.length > 0 && (
                    <div style={{ fontSize: '.8rem', display: 'flex', flexWrap: 'wrap', gap: '.3rem', marginTop: '.35rem' }}>
                      {c.arqueos.map(a => {
                        const df = a.diferencia || 0;
                        const color = !a.cierre ? 'var(--muted)' : df === 0 ? '#10b981' : '#e11d48';
                        return (
                          <span key={a.codigo} style={{ border: `1px solid ${color}`, color, borderRadius: '999px', padding: '.1rem .55rem', whiteSpace: 'nowrap' }}>
                            {TURNOS[a.turno] || a.turno} · {a.responsable} · {a.cierre
                              ? `cerró ${a.cierre} con ${fmtARS(a.contado)}${df === 0 ? ' ✓' : ` (${df > 0 ? '+' : '−'}${fmtARS(Math.abs(df))})`}`
                              : `abierto desde ${a.apertura}`}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </button>
                {open && <Detalle d={d} />}
              </li>
            );
          })}
        </ul>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.75rem', fontSize: '.78rem', color: 'var(--muted)' }}>
          <span>Datos de ATC{data.actualizado ? ` · actualizado ${hora(data.actualizado)}` : ''} · el día va de 05:00 a 05:00</span>
          {data.configurado && (
            <button className="btn-secondary" style={{ fontSize: '.78rem', padding: '.25rem .7rem' }} onClick={actualizar} disabled={trayendo}>
              {trayendo ? 'Trayendo…' : 'Actualizar ahora'}
            </button>
          )}
        </div>
      </>)}
    </section>
  );
}
