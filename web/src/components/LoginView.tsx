import React, { useState } from 'react';
import { ShieldCheck, Wrench, User, Lock, Sparkles, ArrowRight } from 'lucide-react';
import { useRodiAuth } from '../auth/AuthContext';
import { ROLE_METADATA, type UserRole } from '../types/auth';
import { TireScene3D } from './TireScene3D';

const ROLE_ICONS: Record<UserRole, React.ReactNode> = {
  cliente: <User size={18} />,
  mecanico: <Wrench size={18} />,
  admin: <ShieldCheck size={18} />,
};

export const LoginView: React.FC = () => {
  const {
    auth0Configured,
    selectedRoleHint,
    setSelectedRoleHint,
    loginWithAuth0,
    loginDemoRole,
  } = useRodiAuth();
  const [notice, setNotice] = useState<string | null>(null);

  const selectedMeta = ROLE_METADATA[selectedRoleHint];
  const previewStatus =
    selectedRoleHint === 'cliente'
      ? 'optimal'
      : selectedRoleHint === 'mecanico'
      ? 'warning'
      : 'critical';

  const handleAuth0Login = async (signup = false) => {
    setNotice(null);
    try {
      await loginWithAuth0(signup);
    } catch (err) {
      if (err instanceof Error && err.message === 'INSECURE_ORIGIN') {
        setNotice(
          'Auth0 Universal Login requiere HTTPS o localhost (Web Crypto API). Desde IP en HTTP puedes probar todos los roles con el botón Modo Demo de abajo, o abrir la web por HTTPS.'
        );
      } else {
        setNotice(
          'Aún no has configurado VITE_AUTH0_DOMAIN y VITE_AUTH0_CLIENT_ID en web/.env. Usa el botón de acceso Demo debajo o revisa auth0/SETUP_AUTH0.md.'
        );
      }
    }
  };

  return (
    <div className="login-layout">
      <section className="login-visual-panel">
        <div className="brand-header">
          <div className="brand-mark">RODI VIEW</div>
          <span className="brand-sub">HackEPS • React + Three.js • Auth0 • TigerData</span>
        </div>

        <TireScene3D
          healthStatus={previewStatus}
          treadMm={selectedRoleHint === 'cliente' ? 5.2 : selectedRoleHint === 'mecanico' ? 2.4 : 1.4}
          label={`Vista previa • Rol ${selectedMeta.title}`}
        />

        <div className="tech-badges">
          <span>Auth0 Universal Login + RBAC</span>
          <span>Auth0 for AI Agents (CIBA)</span>
          <span>TigerData TimescaleDB + Toolkit</span>
        </div>
      </section>

      <section className="login-form-panel">
        <div className="login-card">
          <div className="status-banner">
            <Lock size={14} />
            <span>
              {auth0Configured
                ? 'Auth0 Tenant conectado'
                : 'Auth0 listo para credenciales (.env) • Modo Demo disponible'}
            </span>
          </div>

          <h1>Acceso Rodi View EPS</h1>
          <p className="subtitle">
            Selecciona tu perfil para iniciar sesión mediante <strong>Auth0</strong> con permisos
            RBAC dedicados y autorización para <strong>AI Agents</strong>.
          </p>

          <div className="role-selector-grid">
            {(['cliente', 'mecanico', 'admin'] as UserRole[]).map((role) => {
              const meta = ROLE_METADATA[role];
              const active = selectedRoleHint === role;
              return (
                <button
                  key={role}
                  type="button"
                  className={`role-tile ${active ? 'active' : ''}`}
                  style={{ '--role-accent': meta.accent } as React.CSSProperties}
                  onClick={() => setSelectedRoleHint(role)}
                >
                  <div className="role-tile-head">
                    {ROLE_ICONS[role]}
                    <span>{meta.title}</span>
                  </div>
                  <small>{meta.badge}</small>
                </button>
              );
            })}
          </div>

          <div className="role-summary-box">
            <strong>Perfil {selectedMeta.title}:</strong>
            <p>{selectedMeta.summary}</p>
            <div className="perm-chips">
              {selectedMeta.permissions.map((perm) => (
                <code key={perm}>{perm}</code>
              ))}
            </div>
          </div>

          <div className="login-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => handleAuth0Login(false)}
            >
              <span>Iniciar sesión con Auth0 ({selectedMeta.title})</span>
              <ArrowRight size={18} />
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={() => handleAuth0Login(true)}
            >
              Crear cuenta nueva en Auth0
            </button>
          </div>

          {notice && <div className="notice-box">{notice}</div>}

          <div className="demo-divider">
            <span>Vista previa rápida sin credenciales Auth0</span>
          </div>

          <button
            type="button"
            className="btn-demo"
            onClick={() => loginDemoRole(selectedRoleHint)}
          >
            <Sparkles size={16} />
            <span>Entrar en Modo Demo como {selectedMeta.title}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
