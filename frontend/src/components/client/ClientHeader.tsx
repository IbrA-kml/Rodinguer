import { LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_META } from '@/auth/roles';
import { initials } from '@/lib/format';

/** Cabecera carbón del portal del cliente: logo, usuario y salir; debajo, la barra de la página. */
export function ClientHeader({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const name = user?.name ?? '';

  return (
    <header className="app-header" data-enter="header">
      <div className="app-header-top">
        <Link to="/" className="cl-logo-link" aria-label="Els meus vehicles">
          <img className="app-logo" src="/rodi-assets/rodilogo.png" alt="Rodi Motor Services" width={653} height={470} />
        </Link>
        <div className="app-user">
          <span className="avatar" aria-hidden>
            {initials(name)}
          </span>
          <span className="app-user-text">
            <strong>{name}</strong>
            <span>
              {user ? ROLE_META[user.role].title : ''}
              {user?.isDemo ? ' · demo' : ''}
            </span>
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Tanca la sessió"
            title="Tanca la sessió"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut aria-hidden />
          </button>
        </div>
      </div>
      {children}
    </header>
  );
}

/** Matrícula española con la franja azul de la UE. */
export function PlateBadge({ plate, size = 'md' }: { plate: string; size?: 'md' | 'lg' }) {
  return (
    <span className={`cl-plate cl-plate-${size}`}>
      <span className="plate-eu" aria-hidden>
        <span className="plate-stars" />E
      </span>
      <span className="cl-plate-text num">{plate.replace(/-/g, ' ')}</span>
    </span>
  );
}
