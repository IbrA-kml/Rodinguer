import { Plus } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { DEMO_TECHNICIAN } from '@/data/demo';
import { initials } from '@/lib/format';
import { LinkButton } from '../ui';
import { Logo } from './Logo';
import { NAV_MAIN, NAV_TOOLS, type NavItem } from './navigation';
import { usePendingDetections } from './usePendingDetections';

export function NavItems({ items, pending, onNavigate }: { items: NavItem[]; pending: number; onNavigate?: () => void }) {
  return (
    <nav className="nav">
      {items.map(({ to, label, icon: Icon, tag, pendingBadge, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
        >
          <Icon aria-hidden />
          <span>{label}</span>
          {pendingBadge && pending > 0 && (
            <span className="nav-badge" aria-label={`${pending} pendientes`}>
              {pending}
            </span>
          )}
          {tag && <span className="nav-tag">{tag}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const pending = usePendingDetections();
  return (
    <aside className="sidebar" aria-label="Navegación principal">
      <Logo />
      <div className="nav-section">General</div>
      <NavItems items={NAV_MAIN} pending={pending} />
      <div className="nav-section">Herramientas</div>
      <NavItems items={NAV_TOOLS} pending={pending} />
      <div className="sidebar-cta">
        <LinkButton to="/nueva-inspeccion" block icon={<Plus />}>
          Nueva inspección
        </LinkButton>
      </div>
      <div className="sidebar-footer">
        <span className="avatar">{initials(DEMO_TECHNICIAN)}</span>
        <div className="who">
          <strong className="truncate">{DEMO_TECHNICIAN}</strong>
          <span>Técnica · Taller Lleida</span>
        </div>
      </div>
    </aside>
  );
}
