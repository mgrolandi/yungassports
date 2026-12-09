import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import {
  soloSocios, getResumen, createEgreso, updateEgreso, deleteEgreso,
  createReintegro, deleteReintegro, exportar,
} from '../controllers/egresosController.js';
import {
  getMes, setMontoServicio, pagar, despagar, createPlan, deletePlan,
} from '../controllers/mensualesController.js';

import { getCajaDiaria, actualizarCajaDiaria } from '../controllers/cajaController.js';
import { getAlquiler } from '../controllers/alquilerController.js';
import {
  getMercaderia, getStock, guardarConteo, crearMovimientoStock, borrarMovimientoStock,
} from '../controllers/mercaderiaController.js';

const router = Router();
router.use(authenticate, soloSocios);

router.get('/caja-diaria',              getCajaDiaria);
router.get('/alquiler',                 getAlquiler);
router.post('/caja-diaria/actualizar',  actualizarCajaDiaria);

router.get('/mercaderia',               getMercaderia);
router.get('/stock',                    getStock);
router.put('/stock/conteo',             guardarConteo);
router.post('/stock/movimientos',       crearMovimientoStock);
router.delete('/stock/movimientos/:id', borrarMovimientoStock);

router.get('/mensuales',                getMes);
router.put('/mensuales/servicio',       setMontoServicio);
router.post('/mensuales/pagar',         pagar);
router.delete('/mensuales/:id/pago',    despagar);
router.post('/cuotas',                  createPlan);
router.delete('/cuotas/:id',            deletePlan);

router.get('/',                   getResumen);
router.get('/exportar',           exportar);
router.post('/',                  createEgreso);
router.put('/:id',                updateEgreso);
router.delete('/:id',             deleteEgreso);
router.post('/reintegros',        createReintegro);
router.delete('/reintegros/:id',  deleteReintegro);

export default router;
