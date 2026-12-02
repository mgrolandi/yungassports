import { apiFetch } from './client';

export const getUsers = ()            => apiFetch('/api/auth/users', null);
export const login    = (userId, pin) => apiFetch('/api/auth/login', null, {
  method: 'POST',
  body: JSON.stringify({ userId, pin }),
});
export const fetchMe  = (token)       => apiFetch('/api/auth/me', token);
