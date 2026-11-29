/**
 * Marcas de tiza del taller: trazos a mano que «tiemblan» (line boil), como los
 * que hace un mecánico con tiza o rotulador. Un solo filtro SVG compartido
 * (#chalk-boil) para todo el panel; el color sale de `currentColor` (.chalk en CSS):
 * rotulador carbón en modo claro, tiza crema en modo oscuro y sobre negro.
 */
import type { ReactNode } from 'react';
import { cx } from '@/lib/format';

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Filtro compartido. Se monta una vez (en el panel). Con reduced motion, el trazo queda quieto. */
export function ChalkDefs() {
  const still = reduced();
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
      <filter id="chalk-boil" x="-10%" y="-30%" width="120%" height="160%">
        <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="3">
          {!still && <animate attributeName="seed" values="3;10;18" dur="0.375s" calcMode="discrete" repeatCount="indefinite" />}
        </feTurbulence>
        <feDisplacementMap in="SourceGraphic" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  vectorEffect: 'non-scaling-stroke' as const,
  filter: 'url(#chalk-boil)',
};

/** Título con subrayado de tiza (dos pasadas, como hecho a mano). */
export function ChalkTitle({ children }: { children: ReactNode }) {
  return (
    <span className="chalk-title">
      {children}
      <svg className="chalk chalk-underline" viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden focusable="false">
        <path d="M3 9 C40 6 85 11 130 7 S180 7 197 5" strokeWidth="3" {...STROKE} />
        <path d="M24 12 C70 10 120 12 168 9" strokeWidth="1.8" opacity="0.7" {...STROKE} />
      </svg>
    </span>
  );
}

/** Círculo de tiza alrededor de algo urgente: se dibuja una vez y luego tiembla. */
export function ChalkCircle({ className, tone }: { className?: string; tone?: 'red' }) {
  return (
    <svg className={cx('chalk chalk-circle', tone && `chalk-${tone}`, className)} viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden focusable="false">
      <path
        pathLength={1}
        d="M30 12 C55 3 92 8 95 28 C98 48 66 58 40 56 C14 54 3 42 6 28 C9 15 26 7 48 8"
        strokeWidth="2.6"
        {...STROKE}
      />
    </svg>
  );
}

/** Subrayado ondulado (cambio preventivo: «vigilar»). */
export function ChalkWave() {
  return (
    <svg className="chalk chalk-wave" viewBox="0 0 60 10" preserveAspectRatio="none" aria-hidden focusable="false">
      <path pathLength={1} d="M2 6 C7 1 11 1 15 5 S23 9 28 5 S36 1 41 5 S50 9 58 4" strokeWidth="2.4" {...STROKE} />
    </svg>
  );
}

/**
 * Tachado de tiza sobre un bloque: dos trazos cruzados, a mano. Se usa sobre las tarjetas
 * del panel mientras no hay ningún vehículo escogido.
 */
export function ChalkStrike({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  return (
    <svg className={cx('chalk chalk-strike', `chalk-strike-${tone}`)} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
      <path d="M7 10 C30 32 52 50 74 70 S88 84 94 90" strokeWidth="3.2" {...STROKE} />
      <path d="M10 13 C34 33 55 53 76 72 S90 86 92 88" strokeWidth="1.6" opacity="0.55" {...STROKE} />
      <path d="M93 9 C70 30 48 52 28 70 S11 86 6 91" strokeWidth="3.2" {...STROKE} />
    </svg>
  );
}

/** Raya de tiza a la altura del mínimo legal en una barra de profundidad. */
export function ChalkLegalMark() {
  return (
    <svg className="chalk chalk-legal" viewBox="0 0 30 6" preserveAspectRatio="none" aria-hidden focusable="false">
      <path d="M1 3.5 C8 2.5 20 4 29 2.6" strokeWidth="2" {...STROKE} />
    </svg>
  );
}

/** Lazo de tiza alrededor de una caja en un SVG (se usa dentro del esquema 2D). */
export function chalkLoop(cx: number, cy: number, rx: number, ry: number): string {
  const p = (dx: number, dy: number) => `${(cx + dx * rx).toFixed(1)} ${(cy + dy * ry).toFixed(1)}`;
  return `M${p(-0.2, -1.02)} C${p(0.55, -1.08)} ${p(1.04, -0.55)} ${p(1.02, 0.05)} C${p(1.0, 0.7)} ${p(0.45, 1.06)} ${p(-0.1, 1.02)} C${p(-0.7, 0.98)} ${p(-1.06, 0.5)} ${p(-1.02, -0.1)} C${p(-0.98, -0.7)} ${p(-0.5, -1.0)} ${p(0.25, -0.98)}`;
}

/** Dibujitos para estados vacíos. */
export function ChalkDoodle({ kind }: { kind: 'camera' | 'check' }) {
  return (
    <svg className="chalk chalk-doodle" viewBox="0 0 64 48" width="64" height="48" aria-hidden focusable="false">
      {kind === 'camera' ? (
        <g strokeWidth="2.4" {...STROKE}>
          <path d="M6 15 C6 12 8 11 11 11 H38 C41 11 42 13 42 16 V35 C42 38 40 39 37 39 H11 C8 39 6 37 6 34 Z" />
          <path d="M42 21 L56 13 V37 L42 29" />
          <circle cx="16" cy="19" r="2.2" />
          {/* flecha de giro 360° */}
          <path d="M14 45 C22 47 34 47 44 44" />
          <path d="M40 41 L44 44 L40 47" />
        </g>
      ) : (
        <g strokeWidth="2.6" {...STROKE}>
          <path d="M32 6 C46 5 56 15 56 25 C56 37 45 44 32 44 C18 44 8 36 8 25 C8 14 17 6 30 6" />
          <path d="M21 25 L29 33 L44 17" />
        </g>
      )}
    </svg>
  );
}
