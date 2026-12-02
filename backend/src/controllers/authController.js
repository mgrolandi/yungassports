import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { query } from '../utils/db.js';

// Ingreso: el socio toca su nombre y pone su PIN de 4 números.
// La primera vez que entra, el PIN que escribe queda como su PIN.

const COLUMNAS = 'id, nombre, color';
const pinValido = p => /^\d{4}$/.test(String(p || ''));

function signToken(user) {
  return jwt.sign({ id: user.id, nombre: user.nombre }, process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '30d' });
}

export async function getUsers(_req, res, next) {
  try {
    const { rows } = await query(`SELECT ${COLUMNAS}, pin_hash IS NULL AS sin_pin FROM usuarios ORDER BY created_at`);
    res.json(rows);
  } catch (err) { next(err); }
}

export async function login(req, res, next) {
  const { userId, pin } = req.body;
  if (!userId) return res.status(400).json({ error: 'Elegí tu nombre' });
  if (!pinValido(pin)) return res.status(400).json({ error: 'El PIN son 4 números' });
  try {
    const { rows: [u] } = await query(`SELECT ${COLUMNAS}, pin_hash FROM usuarios WHERE id = $1`, [userId]);
    if (!u) return res.status(401).json({ error: 'Usuario no encontrado' });
    if (!u.pin_hash) {
      // Primer ingreso: guarda el PIN (solo si sigue vacío, por si dos entran a la vez)
      const hash = await bcrypt.hash(String(pin), 10);
      const { rowCount } = await query('UPDATE usuarios SET pin_hash = $1 WHERE id = $2 AND pin_hash IS NULL', [hash, u.id]);
      if (!rowCount) return res.status(409).json({ error: 'Probá de nuevo' });
    } else if (!(await bcrypt.compare(String(pin), u.pin_hash))) {
      return res.status(401).json({ error: 'PIN incorrecto' });
    }
    const user = { id: u.id, nombre: u.nombre, color: u.color };
    res.json({ token: signToken(user), user });
  } catch (err) { next(err); }
}

export async function me(req, res, next) {
  try {
    const { rows: [u] } = await query(`SELECT ${COLUMNAS} FROM usuarios WHERE id = $1`, [req.user.id]);
    if (!u) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(u);
  } catch (err) { next(err); }
}
