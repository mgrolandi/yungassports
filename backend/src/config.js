// Configuración de Yungas Sports: socios, empleados, conceptos y cuentas.
// Cambiar acá (y en frontend/src/utils/config.jsx) si se suma un socio, un empleado o un concepto.

export const NEGOCIO = 'Yungas Sports';

export const SOCIOS = ['Hugo', 'Pancho', 'Gerardo', 'Gunther'];

// 'Otro' pide una descripción
export const EMPLEADOS = ['Agustin', 'Ale', 'Elena', 'Tomy', 'Otro'];

// ── Reglas para clasificar los egresos de la caja de ATC (se buscan como palabra completa) ──
// Nombres con los que aparecen los empleados en ATC: sus retiros son adelantos de sueldo
export const NOMBRES_EMPLEADOS = ['agustin', 'agustín', 'ale', 'elena', 'tomy', 'tomi', 'tomás', 'tomas'];
// Néstor y los cheques son alquiler
export const PALABRAS_ALQUILER = ['alquiler', 'nestor', 'néstor', 'cheque', 'cheques'];
// Antes de que hubiera cierres de caja (arqueos), Gerardo sacaba y ponía la plata al cerrar y abrir:
// en los días sin arqueo esos movimientos no son ingreso, egreso ni retiro.
export const SOCIOS_CIERRE_CAJA = ['gerardo'];

export const CATEGORIAS = ['alquiler', 'cuota cancha', 'cuota cesped', 'sat', 'edet', 'gas', 'gasnor', 'seguro',
  'alarma', 'internet', 'empleados', 'mantenimiento', 'compras', 'otros'];

export const CUENTAS = ['efectivo', 'mp', 'uala'];

// Servicios que se pagan todos los meses (sección "Gastos del mes")
export const SERVICIOS = ['edet', 'sat', 'gasnor', 'seguro', 'internet', 'alarma'];
export const NOMBRES_SERVICIOS = { edet: 'EDET', sat: 'SAT', gasnor: 'Gasnor', seguro: 'Seguro', internet: 'Internet', alarma: 'Alarma' };
