import { ClipboardList, LogOut, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_META } from '@/auth/roles';
import type { Intervention } from '@/data/types';
import { initials } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import { HeaderChalkboard } from './HeaderChalkboard';
import { HistoryMenu } from './HistoryMenu';
import { PlateSearch } from './PlateSearch';

/** Cabecera negro carbón: logo, matrícula, historial, bolsa de trabajo y usuario; debajo, el vehículo y sus 3 acciones. */
export function AppHeader({
  plates,
  current,
  onSelect,
  history,
  workshop,
  reviewStatus,
  children,
}: {
  plates: { plate: string; label: string }[];
  current: string;
  onSelect: (plate: string) => void;
  history: Intervention[];
  /** Bolsa de trabajo del vehículo, a la derecha del historial. */
  workshop?: ReactNode;
  reviewStatus: string;
  children?: ReactNode;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const name = user?.name ?? '';
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';

  return (
    <header className="app-header">
      <HeaderChalkboard />
      <div className="app-header-top">
        <img className="app-logo" src="/rodi-assets/rodilogo.png" alt="Rodi Motor Services" width={653} height={470} />
        <PlateSearch plates={plates} current={current} onSelect={onSelect} />
        <HistoryMenu items={history} plate={current} />
        <Link className="btn btn-outline btn-sm work-list-link" to={`/treballs?${new URLSearchParams({ m: current })}`}>
          <ClipboardList aria-hidden /> Llista de treballs
        </Link>
        <span className="tag-sample header-review-status">Revisión · {reviewStatus}</span>
        {workshop}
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
            className="icon-btn theme-toggle"
            aria-pressed={dark}
            aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={dark ? 'Modo claro' : 'Modo oscuro'}
            onClick={toggle}
          >
            {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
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
