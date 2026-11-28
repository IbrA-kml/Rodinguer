import { Bell, ChevronDown, FlaskConical, HelpCircle, LogOut, Settings, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_META } from '@/auth/roles';
import { formatRelative, initials } from '@/lib/format';
import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';
import { Badge, Dropdown, SearchInput, useToast } from '../ui';
import { Logo } from './Logo';

export function Header() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, logout } = useAuth();
  const userName = user?.name ?? '';
  const userRole = user ? ROLE_META[user.role].title : '';
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const { data: notifications = [] } = useAsync(() => repository.listNotifications(), []);
  const unread = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/inspecciones?q=${encodeURIComponent(q)}` : '/inspecciones');
  };

  const notYet = () =>
    toast.show({ title: 'Disponible próximamente', description: 'Esta sección aún no está conectada.' });

  return (
    <header className="header">
      <div className="header-mobile-logo">
        <Logo light />
      </div>
      <form onSubmit={onSearch} role="search" className="header-search">
        <SearchInput
          ref={searchRef}
          placeholder="Buscar matrícula, cliente o inspección…"
          aria-label="Buscar inspecciones"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          shortcut="Ctrl K"
        />
      </form>

      <div className="header-actions">
        {repository.isDemo && (
          <Badge tone="yellow" icon={<FlaskConical size={12} />} title="Todos los datos son ficticios">
            Datos de demostración
          </Badge>
        )}

        <Dropdown
          width={340}
          trigger={({ toggle }) => (
            <button className="icon-btn" onClick={toggle} aria-label={`Notificaciones${unread ? `, ${unread} sin leer` : ''}`}>
              <Bell />
              {unread > 0 && <span className="dot" />}
            </button>
          )}
          header={
            <div className="row-between">
              <strong>Notificaciones</strong>
              {unread > 0 && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => repository.markNotificationsRead()}
                >
                  Marcar como leídas
                </button>
              )}
            </div>
          }
        >
          {(close) =>
            notifications.length === 0 ? (
              <p className="muted" style={{ padding: '8px 10px', fontSize: 13 }}>
                No tienes notificaciones.
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  className="dropdown-item"
                  style={{ alignItems: 'flex-start' }}
                  onClick={() => {
                    close();
                    if (n.inspectionId) navigate(`/inspecciones/${n.inspectionId}`);
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      width: 8,
                      height: 8,
                      marginTop: 6,
                      borderRadius: '50%',
                      background: n.read ? 'transparent' : 'var(--yellow)',
                      flexShrink: 0,
                    }}
                  />
                  <span className="grow">
                    <span style={{ display: 'block', fontWeight: 600 }}>{n.title}</span>
                    <span className="muted" style={{ display: 'block', fontSize: 12 }}>
                      {n.description}
                    </span>
                    <span className="subtle" style={{ display: 'block', fontSize: 11, marginTop: 2 }}>
                      {formatRelative(n.at)}
                    </span>
                  </span>
                </button>
              ))
            )
          }
        </Dropdown>

        <Dropdown
          header={
            <div>
              <strong style={{ display: 'block' }}>{userName}</strong>
              <span className="muted" style={{ fontSize: 12 }}>
                {user?.isDemo ? `${userRole} · modo demo` : user?.email || userRole}
              </span>
            </div>
          }
          items={[
            { label: 'Mi perfil', icon: <UserRound />, onSelect: notYet },
            { label: 'Ajustes', icon: <Settings />, onSelect: notYet },
            { label: 'Ayuda', icon: <HelpCircle />, onSelect: notYet },
            { label: '-', onSelect: () => undefined },
            {
              label: 'Cerrar sesión',
              icon: <LogOut />,
              danger: true,
              onSelect: () => {
                logout();
                navigate('/login', { replace: true });
              },
            },
          ]}
          trigger={({ toggle }) => (
            <button className="user-btn" onClick={toggle} aria-label="Menú de usuario">
              <span className="avatar">{initials(userName)}</span>
              <ChevronDown />
            </button>
          )}
        />
      </div>
    </header>
  );
}
