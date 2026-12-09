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
const fmtFechaCorta = f => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
const fmtHoras  = h => `${String(h).replace('.', ',')} h`;
const MEDIOS    = { efectivo: 'Efectivo', transferencia: 'Transferencia', mp: 'MP', cheque: 'Cheque', cuenta_corriente: 'Cta. cte.' };

function Fila({ label, valor, fuerte, color, sangria }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', padding: '.15rem 0 .15rem', paddingLeft: sangria ? '1rem' : 0, fontWeight: fuerte ? 700 : 400, color }}>
      <span>{label}</span><span style={{ whiteSpace: 'nowrap' }}>{valor}</span>
    </div>
  );
}

function Tarjeta({ titulo, valor, sub, fondo, onClick, activa }) {
  return (
    <div onClick={onClick} style={{ background: fondo, borderRadius: '1rem', padding: '1rem', color: '#fff',
      cursor: onClick ? 'pointer' : 'default', outline: activa ? '3px solid #fff' : 'none', outlineOffset: '-3px' }}>
      <p style={{ margin: '0 0 .3rem', fontSize: '.7rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>{titulo}</p>
      <p style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, lineHeight: 1.1 }}>{valor}</p>
      {sub && <p style={{ margin: '.3rem 0 0', fontSize: '.75rem', opacity: .9 }}>{sub}</p>}
      {onClick && <p style={{ margin: '.35rem 0 0', fontSize: '.7rem', opacity: .85 }}>{activa ? 'Ocultar listado ▲' : 'Ver listado ▼'}</p>}
    </div>
  );
}

// Listado de los egresos del mes (de caja o fuera de caja), del más nuevo al más viejo
// Sueldos y adelantos del mes por empleado: egresos de caja de ATC (categoría sueldo) y egresos
// de fuera de caja con concepto empleados. En ATC el empleado sale del nombre en el concepto o comentario.
const ALIAS_EMPLEADOS = { Ale: ['ale'], Agustin: ['agustin', 'agustín'], Elena: ['elena'], Tomy: ['tomy', 'tomi', 'tomás', 'tomas'] };
const LETRA = 'a-z0-9áéíóúüñ';
// Vigilancia: se paga como gasto, pero se muestra con los empleados
const SEGURIDAD = ['vigilancia', 'vigilante', 'policia', 'policía', 'seguridad', 'adicional'];
const esSeguridad = txt => SEGURIDAD.some(k => txt.toLowerCase().includes(k));
const quienEs = txt => {
  const t = txt.toLowerCase();
  if (esSeguridad(t)) return 'Seguridad';
  return Object.keys(ALIAS_EMPLEADOS).find(n => ALIAS_EMPLEADOS[n].some(a => new RegExp(`(^|[^${LETRA}])${a}([^${LETRA}]|$)`).test(t))) || 'Otro';
};
function egresosEmpleados(dias) {
  const movs = [
    ...dias.flatMap(d => (d.caja?.egresos_detalle || []).filter(e => e.cat === 'sueldos' || (['gastos', 'sueldos'].includes(e.cat) && esSeguridad(`${e.concepto} ${e.comentario || ''}`))).map((e, i) => ({
      key: `${d.fecha}c${i}`, fecha: d.fecha, empleado: quienEs(`${e.concepto} ${e.comentario || ''}`),
      texto: `${e.concepto}${e.comentario ? ` (${e.comentario})` : ''}`, de: 'Caja ATC', monto: -e.monto, monto_usd: 0 }))),
    ...dias.flatMap(d => (d.fuera_caja || []).filter(e => !e.no_es_gasto && (e.categoria === 'empleados' || esSeguridad(e.descripcion || ''))).map(e => ({
      key: `f${e.id}`, fecha: d.fecha, empleado: e.categoria !== 'empleados' ? 'Seguridad' : e.empleado || 'Otro',
      texto: e.descripcion || 'Sueldo / adelanto', de: e.origen === 'club' ? `Club (${e.cuenta})` : e.socio, monto: e.monto, monto_usd: e.monto_usd || 0 }))),
  ];
  const por = {};
  for (const m of movs) {
    const x = (por[m.empleado] ??= { empleado: m.empleado, total: 0, total_usd: 0, movs: [] });
    x.total += m.monto; x.total_usd += m.monto_usd; x.movs.push(m);
  }
  const lista = Object.values(por).sort((a, b) => b.total - a.total);
  lista.forEach(x => x.movs.sort((a, b) => b.fecha.localeCompare(a.fecha)));
  return { total: movs.reduce((s, m) => s + m.monto, 0), total_usd: movs.reduce((s, m) => s + m.monto_usd, 0), lista };
}

function ListaEmpleados({ emp }) {
  return (
    <div style={{ background: 'var(--surface2)', borderRadius: '1rem', padding: '.8rem 1rem', marginBottom: '.9rem' }}>
      <p style={{ margin: '0 0 .5rem', fontSize: '.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>
        Empleados y seguridad del mes · por cada uno
      </p>
      {emp.lista.length === 0 && <p style={{ margin: 0, color: 'var(--muted)', fontSize: '.85rem' }}>No hay pagos a empleados este mes.</p>}
      {emp.lista.map(x => (
        <details key={x.empleado} style={{ borderBottom: '1px solid var(--border)', padding: '.35rem 0' }}>
          <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '.75rem', fontSize: '.9rem' }}>
            <span><b>{x.empleado}</b> <span style={{ color: 'var(--muted)', fontSize: '.78rem' }}>· {x.movs.length} pago{x.movs.length === 1 ? '' : 's'}</span></span>
            <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtMix(x.total, x.total_usd)}</span>
          </summary>
          {x.movs.map(m => (
            <div key={m.key} style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', padding: '.25rem 0 .25rem .8rem', fontSize: '.84rem' }}>
              <span>{fmtFechaCorta(m.fecha)} · {m.texto}<span style={{ display: 'block', fontSize: '.74rem', color: 'var(--muted)' }}>{m.de}</span></span>
              <span style={{ whiteSpace: 'nowrap' }}>{fmtMix(m.monto, m.monto_usd)}</span>
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}

function ListaEgresos({ tipo, dias }) {
  const filas = tipo === 'caja'
    ? dias.flatMap(d => (d.caja?.egresos_detalle || []).filter(e => e.cat !== 'retiros')
        .map((e, i) => ({ key: `${d.fecha}${i}`, fecha: d.fecha, hora: e.hora, texto: `${e.concepto}${e.comentario ? ` (${e.comentario})` : ''}`,
          cat: CAT_EGRESO[e.cat] || e.cat, monto: fmtARS(-e.monto), gris: e.cat === 'ajuste' })))
    : dias.flatMap(d => (d.fuera_caja || []).map(e => ({ key: `f${e.id}`, fecha: d.fecha, hora: '',
        texto: `${cap(e.categoria)}${e.empleado ? ` · ${e.empleado}` : ''}${e.descripcion ? ` · ${e.descripcion}` : ''}`,
        cat: e.origen === 'club' ? `club (${e.cuenta})` : e.socio, monto: fmtMix(e.monto, e.monto_usd), gris: e.no_es_gasto })));
  return (
    <div style={{ background: 'var(--surface2)', borderRadius: '1rem', padding: '.8rem 1rem', marginBottom: '.9rem' }}>
      <p style={{ margin: '0 0 .5rem', fontSize: '.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>
        {tipo === 'caja' ? 'Egresos de caja del mes' : 'Egresos fuera de caja del mes'} ({filas.length})
      </p>
      {filas.length === 0 && <p style={{ margin: 0, color: 'var(--muted)', fontSize: '.85rem' }}>No hay egresos este mes.</p>}
      {filas.map(f => (
        <div key={f.key} style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', padding: '.35rem 0', borderBottom: '1px solid var(--border)',
          fontSize: '.86rem', color: f.gris ? 'var(--muted)' : undefined }}>
          <span>{fmtFechaCorta(f.fecha)}{f.hora ? ` ${f.hora}` : ''} · {f.texto}
            <span style={{ display: 'block', fontSize: '.75rem', color: 'var(--muted)' }}>{f.cat}{f.gris ? ' · no se cuenta como gasto' : ''}</span>
          </span>
          <span style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{f.monto}</span>
        </div>
      ))}
    </div>
  );
}

// Paleta categórica (validada para fondo oscuro, apta daltonismo): azul, naranja, aqua
const SERIES = ['#338ced', '#e76624', '#00a888', '#c652a8'];

// Barra segmentada: cada parte su bloque con el % adentro; la leyenda da nombre y monto
function Porciones({ titulo, partes }) {
  const ps = partes.filter(p => p.valor > 0);
  const total = ps.reduce((s, p) => s + p.valor, 0);
  const [hover, setHover] = useState(null);
  return (
    <div style={{ background: 'var(--surface2)', borderRadius: '1rem', padding: '1rem' }}>
      <p style={{ margin: '0 0 .6rem', fontSize: '.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>
        {titulo}
      </p>
      {total === 0 ? <p style={{ margin: 0, color: 'var(--muted)', fontSize: '.85rem' }}>Sin datos este mes</p> : (<>
        <div role="img" aria-label={`${titulo}: ${ps.map(p => `${p.nombre} ${fmtARS(p.valor)} (${Math.round(p.valor / total * 100)}%)`).join(', ')}`}
          style={{ display: 'flex', gap: '2px', height: '28px' }}>
          {ps.map((p, i) => {
            const pct = p.valor / total * 100;
            return (
              <div key={p.nombre} title={`${p.nombre}: ${fmtARS(p.valor)} (${Math.round(pct)}%)`}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                style={{ flexGrow: p.valor, flexBasis: 0, minWidth: '2px', background: p.color, borderRadius: '4px',
                  display: 'flex', alignItems: 'center', paddingLeft: '.4rem', overflow: 'hidden',
                  color: '#fff', fontSize: '.78rem', fontWeight: 700, opacity: hover == null || hover === i ? 1 : .55 }}>
                {pct >= 12 ? `${Math.round(pct)}%` : ''}
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: '.6rem', display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
          {ps.map((p, i) => {
            const pct = Math.round(p.valor / total * 100);
            return (
              <div key={p.nombre} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                style={{ display: 'flex', alignItems: 'center', gap: '.45rem', fontSize: '.85rem' }}>
                <span style={{ width: '.7rem', height: '.7rem', borderRadius: '3px', background: p.color, flexShrink: 0 }} />
                <span style={{ flex: 1 }}>{p.nombre}{pct < 12 ? ` · ${pct}%` : ''}</span>
                <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtARS(p.valor)}</span>
              </div>
            );
          })}
        </div>
      </>)}
    </div>
  );
}

function PlataActual({ actual }) {
  if (!actual) return null;
  const { en_caja: c, fuera_caja: f, mp } = actual;
  const total = (c?.monto || 0) + (f?.saldo || 0) + (mp?.saldo || 0);
  return (<>
    <div style={{ background: 'var(--surface2)', borderRadius: '1rem', padding: '.9rem 1.1rem', marginBottom: '.6rem',
      display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '.5rem', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '.78rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', fontWeight: 600 }}>Plata del club hoy</span>
      <span style={{ fontSize: '1.6rem', fontWeight: 800 }}>{fmtARS(total)}</span>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', gap: '.6rem', marginBottom: '.9rem' }}>
      <div style={{ background: 'linear-gradient(135deg, #10b981 0%, #047857 100%)', borderRadius: '1rem', padding: '1.1rem', color: '#fff' }}>
        <p style={{ margin: '0 0 .3rem', fontSize: '.72rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>Efectivo en caja ahora</p>
        <p style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800, lineHeight: 1.1 }}>{c ? fmtARS(c.monto) : '—'}</p>
        {c && (
          <p style={{ margin: '.35rem 0 0', fontSize: '.75rem', opacity: .9 }}>
            {c.abierto
              ? `Turno ${(TURNOS[c.turno] || c.turno || '').toLowerCase()} abierto (${c.responsable}) · lo que calcula ATC`
              : `Contado al cerrar ${c.hora} (${c.responsable})`}
          </p>
        )}
      </div>
      <div style={{ background: 'linear-gradient(135deg, #6366f1 0%, #4338ca 100%)', borderRadius: '1rem', padding: '1.1rem', color: '#fff' }}>
        <p style={{ margin: '0 0 .3rem', fontSize: '.72rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>Efectivo fuera de caja</p>
        <p style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800, lineHeight: 1.1 }}>{fmtARS(f.saldo)}</p>
        <p style={{ margin: '.35rem 0 0', fontSize: '.75rem', opacity: .9 }}>
          Desde el {fmtFechaCorta(f.desde)}: retiros de caja {fmtARS(f.retiros)} − pagado en efectivo {fmtARS(f.egresos + f.reintegros)}
        </p>
        {f.movimientos?.length > 0 && (
          <details style={{ marginTop: '.5rem', fontSize: '.8rem' }}>
            <summary style={{ cursor: 'pointer', opacity: .9 }}>Ver detalle ({f.movimientos.length})</summary>
            <div style={{ marginTop: '.4rem', background: 'rgba(0,0,0,.18)', borderRadius: '.6rem', padding: '.4rem .6rem' }}>
              {f.movimientos.map((m, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '.6rem', padding: '.2rem 0',
                  borderBottom: i < f.movimientos.length - 1 ? '1px solid rgba(255,255,255,.15)' : 'none' }}>
                  <span>
                    {fmtFechaCorta(m.fecha)} · {m.tipo === 'retiro' ? 'Retiro ATC' : 'Pagado'} · {m.descripcion}
                  </span>
                  <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{m.monto > 0 ? '+' : '−'}{fmtARS(Math.abs(m.monto))}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
      <div style={{ background: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)', borderRadius: '1rem', padding: '1.1rem', color: '#fff' }}>
        <p style={{ margin: '0 0 .3rem', fontSize: '.72rem', opacity: .85, textTransform: 'uppercase', letterSpacing: '.05em' }}>Mercado Pago</p>
        <p style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800, lineHeight: 1.1 }}>{fmtARS(mp?.saldo)}</p>
        <p style={{ margin: '.35rem 0 0', fontSize: '.75rem', opacity: .9 }}>
          Según ATC desde el {fmtFechaCorta(mp.desde)}: cobrado por MP y transferencia {fmtARS(mp.cobrado)} − pagado desde MP {fmtARS(mp.pagado)}
        </p>
      </div>
    </div>
  </>);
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
        {c.ingresos.cheque > 0 && <Fila label="Cheque (cuenta del locador, para el alquiler)" valor={fmtARS(c.ingresos.cheque)} />}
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
            <Fila key={i} label={`${e.hora} · ${e.concepto}${e.comentario ? ` (${e.comentario})` : ''} · ${CAT_EGRESO[e.cat] || e.cat}${e.medio ? ` · ${MEDIOS[e.medio] || e.medio}` : ''}${e.usuario ? ` · cargó ${e.usuario}` : ''}`} valor={fmtARS(-e.monto)} />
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
  const [lista,   setLista]   = useState(null);   // listado de egresos abierto: 'caja' | 'fuera' | null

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
  const emp = data ? egresosEmpleados(data.dias) : null;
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

        <PlataActual actual={data.actual} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(9.5rem, 1fr))', gap: '.6rem', marginBottom: '.9rem' }}>
          <Tarjeta titulo="Cobrado en caja" valor={fmtARS(t.cobrado)} sub={`Prom. diario ${fmtARS(t.promedio_diario)}`}
            fondo="linear-gradient(135deg, #10b981 0%, #059669 100%)" />
          <Tarjeta titulo="Canchas" valor={fmtARS(t.canchas)} sub={`${t.turnos} turnos · ${fmtHoras(t.horas)}`}
            fondo="linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)" />
          <Tarjeta titulo="Cantina" valor={fmtARS(t.cantina + t.accesorios)}
            sub={t.accesorios ? `Incluye accesorios ${fmtARS(t.accesorios)}` : null}
            fondo="linear-gradient(135deg, #a855f7 0%, #9333ea 100%)" />
          <Tarjeta titulo="Egresos de caja" valor={fmtARS(t.egresos_caja)} sub={t.retiros ? `Retiros a efectivo fuera de caja: ${fmtARS(t.retiros)} (no es gasto)` : null}
            fondo="linear-gradient(135deg, #f59e0b 0%, #d97706 100%)"
            onClick={() => setLista(l => l === 'caja' ? null : 'caja')} activa={lista === 'caja'} />
          <Tarjeta titulo="Egresos fuera de caja" valor={fmtMix(t.fuera_caja, t.fuera_caja_usd)}
            fondo="linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)"
            onClick={() => setLista(l => l === 'fuera' ? null : 'fuera')} activa={lista === 'fuera'} />
          <Tarjeta titulo="Empleados" valor={fmtMix(emp.total, emp.total_usd)} sub={`${emp.lista.filter(x => !['Otro', 'Seguridad'].includes(x.empleado)).length} empleados · sueldos, adelantos y seguridad`}
            fondo="linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)"
            onClick={() => setLista(l => l === 'empleados' ? null : 'empleados')} activa={lista === 'empleados'} />
          <Tarjeta titulo="Resultado del mes" valor={fmtARS(t.resultado)}
            sub={t.diferencias_caja ? `Diferencias de caja ${fmtARS(t.diferencias_caja)}` : 'Sin diferencias de caja'}
            fondo="linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)" />
        </div>

        {lista === 'empleados' ? <ListaEmpleados emp={emp} /> : lista && <ListaEgresos tipo={lista} dias={data.dias} />}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(15rem, 1fr))', gap: '.6rem', marginBottom: '.9rem' }}>
          <Porciones titulo="Canchas vs cantina (lo vendido)" partes={[
            { nombre: 'Canchas', valor: t.canchas, color: SERIES[0] },
            { nombre: t.accesorios ? 'Cantina y accesorios' : 'Cantina', valor: t.cantina + t.accesorios, color: SERIES[1] },
            { nombre: 'Clases', valor: t.clases, color: SERIES[2] },
          ]} />
          <Porciones titulo="Cómo se cobró" partes={[
            { nombre: 'Efectivo', valor: t.efectivo, color: SERIES[0] },
            { nombre: 'Mercado Pago', valor: t.mp, color: SERIES[1] },
            { nombre: 'Transferencia', valor: t.transferencia, color: SERIES[2] },
            { nombre: 'Cheque', valor: t.cheque || 0, color: SERIES[3] },
          ]} />
        </div>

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
