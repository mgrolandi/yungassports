import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { getUsers, login } from '../api/auth';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];

export default function Login() {
  const { saveSession } = useAuth();
  const [usuarios, setUsuarios] = useState([]);
  const [elegido,  setElegido]  = useState(null);
  const [pin,      setPin]      = useState('');
  const [error,    setError]    = useState('');
  const [loading,  setLoading]  = useState(false);

  useEffect(() => {
    getUsers().then(setUsuarios).catch(() => setError('No se pudo cargar los socios.'));
  }, []);

  async function entrar(p) {
    setLoading(true); setError('');
    try { saveSession(await login(elegido.id, p)); }
    catch (err) { setError(err.message); setPin(''); }
    finally { setLoading(false); }
  }

  function tecla(t) {
    if (loading || !t) return;
    if (t === '⌫') { setPin(p => p.slice(0, -1)); return; }
    const p = (pin + t).slice(0, 4);
    setPin(p);
    if (p.length === 4) entrar(p);
  }

  return (
    <div className="login-page">
      <h1 className="login-title">⚽ Yungas Sports</h1>

      {!elegido ? (
        <div className="avatar-grid">
          <div className="avatar-row">
            {usuarios.map(u => (
              <button key={u.id} className="avatar-card" onClick={() => { setElegido(u); setPin(''); setError(''); }}>
                <div className="avatar-circle" style={{ background: u.color }}>{u.nombre.charAt(0).toUpperCase()}</div>
                <span className="avatar-name">{u.nombre}</span>
              </button>
            ))}
          </div>
          {error && <p className="pin-error">{error}</p>}
        </div>
      ) : (
        <div className="pin-section">
          <span className="pin-label">
            {elegido.sin_pin ? `${elegido.nombre}, elegí tu PIN de 4 números` : `Hola ${elegido.nombre}, ingresá tu PIN`}
          </span>
          <div className="pin-dots">
            {[0, 1, 2, 3].map(i => <span key={i} className={`pin-dot ${i < pin.length ? 'filled' : ''}`} />)}
          </div>
          {elegido.sin_pin && <span className="pin-label" style={{ fontSize: '.8rem' }}>Acordatelo: vas a usar este PIN cada vez que entres.</span>}
          {error && <p className="pin-error">{error}</p>}
          <div className="keypad">
            {TECLAS.map((t, i) => (
              <button key={i} className={`keypad-btn ${t === '⌫' ? 'keypad-del' : ''}`} style={!t ? { visibility: 'hidden' } : undefined}
                onClick={() => tecla(t)} disabled={loading}>{t}</button>
            ))}
          </div>
          <button className="btn-secondary" onClick={() => { setElegido(null); setPin(''); setError(''); }}>Volver</button>
          {loading && <p className="loading">Entrando...</p>}
        </div>
      )}
    </div>
  );
}
