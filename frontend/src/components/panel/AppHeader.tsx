import { ListChecks, LogOut, Moon, Sun } from 'lucide-react';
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

/** Cabecera negro carbón: logo, matrícula, historial i usuari; debajo, el vehículo y sus 3 acciones. */
export function AppHeader({
  plates,
  current,
  onSelect,
  history,
  reviewStatus,
  children,
}: {
  plates: { plate: string; label: string }[];
  current: string | null;
  onSelect: (plate: string) => void;
  history: Intervention[];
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
        {/* Llista de vehicles del taller: sense assignar (per acceptar) i assignats */}
        <Link className="history-trigger header-list-link" to="/matricules">
          <ListChecks aria-hidden />
          <span className="history-trigger-text">Llista de vehicles</span>
        </Link>
        {current && <HistoryMenu items={history} plate={current} />}
        {current && <span className="tag-sample header-review-status">Revisió · {reviewStatus}</span>}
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
            aria-label={dark ? 'Canvia al mode clar' : 'Canvia al mode fosc'}
            title={dark ? 'Mode clar' : 'Mode fosc'}
            onClick={toggle}
          >
            {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
          </button>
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
