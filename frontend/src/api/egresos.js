import { apiFetch, apiUrl } from './client';

const BASE = '/api/egresos';

export const getEgresos    = (token)           => apiFetch(BASE, token);
export const createEgreso  = (token, body)     => apiFetch(BASE, token, { method: 'POST', body: JSON.stringify(body) });
export const updateEgreso  = (token, id, body) => apiFetch(`${BASE}/${id}`, token, { method: 'PUT', body: JSON.stringify(body) });
export const deleteEgreso  = (token, id)       => apiFetch(`${BASE}/${id}`, token, { method: 'DELETE' });
export const createReintegro     = (token, body)     => apiFetch(`${BASE}/reintegros`, token, { method: 'POST', body: JSON.stringify(body) });
export const deleteReintegro     = (token, id)       => apiFetch(`${BASE}/reintegros/${id}`, token, { method: 'DELETE' });

export const getMensuales        = (token, mes)      => apiFetch(`${BASE}/mensuales?mes=${mes}`, token);
export const setMontoServicio    = (token, body)     => apiFetch(`${BASE}/mensuales/servicio`, token, { method: 'PUT', body: JSON.stringify(body) });
export const pagarMensual        = (token, body)     => apiFetch(`${BASE}/mensuales/pagar`, token, { method: 'POST', body: JSON.stringify(body) });
export const despagarMensual     = (token, id)       => apiFetch(`${BASE}/mensuales/${id}/pago`, token, { method: 'DELETE' });
export const createPlanCuotas    = (token, body)     => apiFetch(`${BASE}/cuotas`, token, { method: 'POST', body: JSON.stringify(body) });
export const deletePlanCuotas    = (token, id)       => apiFetch(`${BASE}/cuotas/${id}`, token, { method: 'DELETE' });

export const getAlquilerPeriodo  = (token, desde, hasta) => apiFetch(`${BASE}/alquiler/periodo?desde=${desde}&hasta=${hasta}`, token);
export const getAlquiler         = (token)           => apiFetch(`${BASE}/alquiler`, token);
export const getCajaDiaria        = (token, mes)      => apiFetch(`${BASE}/caja-diaria?mes=${mes}`, token);
export const actualizarCajaDiaria = (token)           => apiFetch(`${BASE}/caja-diaria/actualizar`, token, { method: 'POST' });

export const getMercaderia        = (token, desde, hasta) => apiFetch(`${BASE}/mercaderia?desde=${desde}&hasta=${hasta}`, token);

export async function exportarEgresos(token) {
  const res = await fetch(apiUrl(`${BASE}/exportar`), { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('No se pudo exportar');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'yungas-egresos.csv';
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
