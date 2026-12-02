export function errorHandler(err, req, res, _next) {
  console.error(err);

  if (err.code === '23505') {
    return res.status(409).json({ error: 'Ya existe un registro con esos datos' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Referencia a un recurso que no existe' });
  }

  res.status(err.status || 500).json({
    error: err.message || 'Error interno del servidor',
  });
}
