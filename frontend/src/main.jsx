import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';

// Los <input type="number"> cambian de valor si el mouse hace scroll mientras
// están enfocados (ej: tipear un monto y luego scrollear la página). Sacarles
// el foco evita que un scroll accidental corrija el monto ingresado.
document.addEventListener('wheel', () => {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement && el.type === 'number') el.blur();
}, { passive: true });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
