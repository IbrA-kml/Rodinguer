import { Link } from 'react-router-dom';
import { cx } from '@/lib/format';

/** Marca provisional de RODI VISION (no es el logotipo oficial de Rodi). */
function Mark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
      <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ light, compact }: { light?: boolean; compact?: boolean }) {
  return (
    <Link to="/" className={cx('logo', light && 'light')} aria-label="RODI VISION, ir al inicio">
      <span className="logo-mark">
        <Mark />
      </span>
      {!compact && (
        <span className="logo-text">
          <span className="logo-name">
            RODI <b>VISION</b>
          </span>
          {!light && <span className="logo-sub">Inspección inteligente</span>}
        </span>
      )}
    </Link>
  );
}
