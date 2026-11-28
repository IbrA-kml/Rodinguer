import React from 'react';
import { useRodiAuth } from './auth/AuthContext';
import { LoginView } from './components/LoginView';
import { RoleDashboard } from './components/RoleDashboard';

export default function App() {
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
