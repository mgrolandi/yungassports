import 'dotenv/config';
import { readFile } from 'fs/promises';
import express from 'express';
import cors from 'cors';
import authRoutes    from './routes/auth.js';
import egresosRoutes from './routes/egresos.js';
import { exportarPlanilla } from './controllers/planillaController.js';
import { apiLimiter }   from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';
import { query }        from './utils/db.js';
import { iniciarSincronizacionCaja } from './services/atcCaja.js';
import { iniciarMp } from './services/mpSaldo.js';
import { SOCIOS } from './config.js';

const app  = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map(s => s.trim());
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: origen no permitido: ${origin}`));
  },
}));
app.use(express.json());
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
// Exportación para la planilla de Google (con token propio, va antes del router con login)
app.get('/api/egresos/planilla', exportarPlanilla);
app.use('/api/egresos', egresosRoutes);

app.use(errorHandler);

const COLORES = ['#0ea5e9', '#f43f5e', '#10b981', '#f59e0b', '#8b5cf6', '#14b8a6'];

// Crea las tablas (si no existen) y los socios que falten
async function prepararBase() {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await query(sql);
  for (const [i, nombre] of SOCIOS.entries()) {
    await query('INSERT INTO usuarios (nombre, color) VALUES ($1, $2) ON CONFLICT (nombre) DO NOTHING',
      [nombre, COLORES[i % COLORES.length]]);
  }
  console.log('Base lista');
}

prepararBase()
  .catch(err => console.error('Error preparando la base:', err.message))
  .finally(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
    iniciarSincronizacionCaja();   // trae la caja de ATC al arrancar y después cada hora
    iniciarMp();                   // pide el reporte de liquidaciones de MP (saldo) al arrancar y cada 3 h
  });
