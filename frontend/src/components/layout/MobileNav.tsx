import { ClipboardCheck, LayoutDashboard, Menu, Plus, ScanSearch } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { NavItems } from './Sidebar';
import { NAV_MAIN, NAV_TOOLS } from './navigation';
import { usePendingDetections } from './usePendingDetections';

const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : undefined);

/** Navegación inferior en móvil y tablet, con hoja «Más» para el resto de secciones. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pending = usePendingDetections();
  const { pathname } = useLocation();
  const inSheet = ['/neumaticos', '/timamfaya', '/informes'].some((p) => pathname.startsWith(p));

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <nav className="mobile-nav" aria-label="Navegación principal">
        <NavLink to="/" end className={cls}>
          <LayoutDashboard aria-hidden />
          Inicio
        </NavLink>
        <NavLink to="/inspecciones" className={cls}>
          <ClipboardCheck aria-hidden />
          Inspecciones
        </NavLink>
        <NavLink to="/nueva-inspeccion" className="fab" aria-label="Nueva inspección">
          <span className="fab-circle">
            <Plus aria-hidden />
          </span>
          Nueva
        </NavLink>
        <NavLink to="/rodi-ai" className={cls}>
          <ScanSearch aria-hidden />
          Rodi AI{pending > 0 ? ` · ${pending}` : ''}
        </NavLink>
        <button className={inSheet ? 'active' : undefined} onClick={() => setOpen(true)} aria-expanded={open}>
          <Menu aria-hidden />
          Más
        </button>
      </nav>
      {open &&
        createPortal(
          <>
            <div className="mobile-sheet-overlay" onClick={() => setOpen(false)} />
            <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label="Más secciones">
              <div className="grab" />
              <NavItems items={NAV_TOOLS} pending={pending} onNavigate={() => setOpen(false)} />
              <div className="nav-section">General</div>
              <NavItems items={NAV_MAIN} pending={pending} onNavigate={() => setOpen(false)} />
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
