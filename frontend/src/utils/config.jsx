// Constantes y helpers compartidos de Yungas Sports.
// Socios, empleados y conceptos: tienen que coincidir con backend/src/config.js

export const CATEGORIAS = ['alquiler', 'cuota cancha', 'cuota cesped', 'sat', 'edet', 'gas', 'gasnor', 'seguro',
  'alarma', 'internet', 'empleados', 'mantenimiento', 'compras', 'otros'];
export const CUENTAS = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'mp',       label: 'MP' },
  { id: 'uala',     label: 'Ualá' },
];
export const SOCIOS  = ['Hugo', 'Pancho', 'Gerardo', 'Gunther'];
export const EMPLEADOS = ['Agustin', 'Ale', 'Elena', 'Tomy', 'Otro'];
export const COLORES = { Hugo: '#0ea5e9', Pancho: '#f43f5e', Gerardo: '#10b981', Gunther: '#f59e0b', club: '#6366f1' };
export const PAGE_SIZE = 15;

export const fmtARS   = n => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n ?? 0);
export const fmtUSD   = n => `USD ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n ?? 0)}`;
// Muestra pesos y/o dólares; si ambos son 0 muestra $0
export const fmtMix   = (p, u) => [p > 0 || !(u > 0) ? fmtARS(p) : null, u > 0 ? fmtUSD(u) : null].filter(Boolean).join(' · ');
export const fmtFecha = d => d ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—';
// Fecha local (no UTC) para que a la noche no salte al día siguiente
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const cap      = s => s.charAt(0).toUpperCase() + s.slice(1);
export const cuentaLabel = id => CUENTAS.find(c => c.id === id)?.label ?? id;

export const EGRESO_INIT    = () => ({ fecha: todayStr(), categoria: 'alquiler', descripcion: '', monto: '', monto_usd: '', origen: 'club', cuenta: 'efectivo', socio: SOCIOS[0], empleado: EMPLEADOS[0] });
export const REINTEGRO_INIT = (socio = SOCIOS[0], monto = '', monto_usd = '') => ({ fecha: todayStr(), socio, cuenta: 'efectivo', monto, monto_usd, descripcion: '' });

export function Chips({ options, value, onChange }) {
  return (
    <div className="chip-group">
      {options.map(o => {
        const id = typeof o === 'string' ? o : o.id;
        const label = typeof o === 'string' ? o : o.label;
        return (
          <button key={id} type="button" className={`chip ${value === id ? 'active' : ''}`} onClick={() => onChange(id)}>{label}</button>
        );
      })}
    </div>
  );
}

export const labelStyle = { margin: '0 0 .85rem', fontSize: '.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 };
export const iconBtn    = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', lineHeight: 1 };
