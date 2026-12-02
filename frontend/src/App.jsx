import { AuthProvider, useAuth } from './context/AuthContext';
import Login   from './pages/Login';
import Egresos from './pages/Egresos';

function Shell() {
  const { user, loading, logout } = useAuth();

  if (loading) return <p className="loading" style={{ padding: '2rem' }}>Cargando...</p>;
  if (!user)   return <Login />;

  return (
    <div>
      <header>
        <div className="header-user">
          <span className="header-avatar" style={{ background: user.color }}>
            {user.nombre.charAt(0).toUpperCase()}
          </span>
          <span>{user.nombre}</span>
        </div>
        <button onClick={logout}>Salir</button>
      </header>
      <main><Egresos /></main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
