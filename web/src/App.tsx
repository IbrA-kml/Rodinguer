import React from 'react';
import { useRodiAuth } from './auth/AuthContext';
import { LoginView } from './components/LoginView';
import { RoleDashboard } from './components/RoleDashboard';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="loading-screen" style={{ padding: 24, textAlign: 'center' }}>
          <h2>Error cargando Rodi View EPS</h2>
          <p style={{ color: '#fca5a5', maxWidth: 480 }}>{this.state.error.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const { isAuthenticated, isLoading } = useRodiAuth();

  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <p>Verificando sesión con Auth0...</p>
      </div>
    );
  }

  return isAuthenticated ? <RoleDashboard /> : <LoginView />;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}
