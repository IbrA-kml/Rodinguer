import { useId } from 'react';
import { cx } from '@/lib/format';
import type { MascotState } from './RodiMascot';

const PALETTE = {
  dark: { line: '#F5EFE3', ink: '#1B1C1F', body: '#2A2D33' },
  light: { line: '#1B1C1F', ink: '#1B1C1F', body: '#3A3E46' },
};
const FACE = '#FFD100';
/** «!» de alerta en tiza roja: se lee sobre fondo claro y oscuro (como el círculo de rueda urgente). */
const BANG = '#FF5A5F';

/** Muescas del dibujo del neumático, entre el aro de la llanta y el borde. */
const TREAD = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
  const a = (deg * Math.PI) / 180;
  const p = (r: number) => `${(60 + r * Math.cos(a)).toFixed(1)} ${(54 + r * Math.sin(a)).toFixed(1)}`;
  return `M${p(26)} L${p(30.5)}`;
});

/**
 * Rodi dibujado a mano: neumático sin gorra, con trazo de línea que «hierve» (line boil),
 * relleno de color desplazado del trazo y bracitos y piernas de palo.
 *
 * El temblor es un filtro SVG (feTurbulence + feDisplacementMap) cuya semilla
 * cambia unas 8 veces por segundo: como redibujar cada fotograma a mano.
 * `theme`: 'dark' = líneas crema para fondos oscuros; 'light' = líneas carbón.
 */
export function RodiDoodle({
  state = 'idle',
  size = 120,
  theme = 'dark',
  boil = true,
  full = false,
  className,
}: {
  state?: MascotState;
  size?: number;
  theme?: 'dark' | 'light';
  boil?: boolean;
  /** Cuerpo entero aunque sea pequeño (por defecto, por debajo de 80 px solo la cabeza). */
  full?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const lineF = `boil-l${uid}`;
  const fillF = `boil-f${uid}`;
  const c = PALETTE[theme];
  const alert = state === 'alert';
  const talking = state === 'talking';
  // Por debajo de 80 px, solo la cabeza (sin brazos, piernas ni muescas) y más encuadrada:
  // el cuerpo entero se vuelve un garabato. El trazo engorda para que no se pierda.
  const compact = !full && size < 80;
  const sw = compact ? 4.4 : 2.6;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animateSeed = boil && !reduced;

  return (
    <svg
      className={cx('doodle', `doodle-${state}`, className)}
      width={size}
      height={size}
      viewBox={compact ? '21 15 78 78' : '0 0 120 120'}
      aria-hidden
      focusable="false"
    >
      <defs>
        <filter id={lineF} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="2">
            {animateSeed && <animate attributeName="seed" values="2;9;17" dur="0.375s" calcMode="discrete" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale={boil ? 3 : 0} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={fillF} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="1" seed="5">
            {animateSeed && <animate attributeName="seed" values="5;11" dur="0.5s" calcMode="discrete" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale={boil ? 2.4 : 0} xChannelSelector="G" yChannelSelector="R" />
        </filter>
      </defs>

      {/* Piernas: fuera del grupo que flota, los pies se quedan en el suelo */}
      {!compact && (
        <g filter={`url(#${lineF})`} stroke={c.line} strokeWidth={sw} strokeLinecap="round" fill="none">
          <path d="M53 87 L51 100" />
          <path d="M67 87 L69 100" />
          <ellipse cx="48.5" cy="102" rx="5" ry="2.6" fill={c.line} stroke="none" />
          <ellipse cx="71.5" cy="102" rx="5" ry="2.6" fill={c.line} stroke="none" />
        </g>
      )}

      <g className="doodle-body">
        {/* Rellenos, desplazados del trazo como en una impresión mal registrada */}
        <g filter={`url(#${fillF})`}>
          <circle cx="62.5" cy="56.5" r="33" fill={c.body} />
          <circle cx="57.5" cy="57" r="22" fill={FACE} />
        </g>

        {/* Trazo crema que hierve */}
        <g filter={`url(#${lineF})`} stroke={c.line} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="60" cy="54" r="34" />
          <circle cx="60" cy="54" r="22" />
          {!compact && TREAD.map((d) => <path key={d} d={d} strokeWidth={sw * 0.8} />)}

          {/* Brazos con manos redondas */}
          {!compact && <path d="M26.5 58 C20 59 16 61 12 64" />}
          {!compact && <circle cx="10.5" cy="65" r="3.2" fill={c.line} stroke="none" />}
          {!compact && !talking && (
            <>
              <path d="M93.5 58 C100 59 104 61 108 64" />
              <circle cx="109.5" cy="65" r="3.2" fill={c.line} stroke="none" />
            </>
          )}
        </g>

        {/* Hablando: el brazo derecho saluda */}
        {talking && !compact && (
          <g className="doodle-wave" filter={`url(#${lineF})`} stroke={c.line} strokeWidth={sw} strokeLinecap="round" fill="none">
            <path d="M93.5 56 C101 52 105 46 107 39" />
            <circle cx="107.5" cy="36" r="3.2" fill={c.line} stroke="none" />
          </g>
        )}

        {/* Cara (tinta oscura sobre el amarillo) */}
        <g filter={`url(#${lineF})`} stroke={c.ink} strokeWidth={sw * 0.75} strokeLinecap="round" fill="none">
          {alert ? (
            <>
              <path d="M46 43 L55 40.5" />
              <path d="M65 40.5 L74 43" />
            </>
          ) : (
            <>
              <path d="M46 46.5 L55 45.5" />
              <path d="M65 45.5 L74 46.5" />
            </>
          )}
          <g className="doodle-eyes" fill={c.ink} stroke="none">
            <ellipse cx="51" cy="52.5" rx={alert ? 2.9 : 2.4} ry={alert ? 3.8 : 2.9} />
            <ellipse cx="69" cy="52.5" rx={alert ? 2.9 : 2.4} ry={alert ? 3.8 : 2.9} />
            <circle cx="51.9" cy="51.4" r="0.8" fill="#fff" />
            <circle cx="69.9" cy="51.4" r="0.8" fill="#fff" />
          </g>
          {alert ? (
            <ellipse cx="60" cy="63.5" rx="2" ry="2.5" fill={c.ink} stroke="none" />
          ) : talking ? (
            <path
              className="doodle-mouth"
              d="M55.5 61.5 Q60 62 64.5 61 Q63.5 67 60 67 Q56.5 67 55.5 61.5 Z"
              fill={c.ink}
              strokeWidth={sw * 0.5}
            />
          ) : (
            <path d="M55.5 62.5 Q60.5 64.6 65 61.2" />
          )}
        </g>
      </g>

      {/* Alerta: «!» y rayitas de susto dibujadas a mano */}
      {alert && (
        <g className="doodle-bang" filter={`url(#${lineF})`} stroke={BANG} strokeWidth={sw} strokeLinecap="round" fill="none">
          <path d="M104 8 L101.5 22" />
          <circle cx="100.5" cy="28" r="2.3" fill={BANG} stroke="none" />
          <path d="M90 12 L93 17" strokeWidth={sw * 0.8} />
          <path d="M110 22 L115 20" strokeWidth={sw * 0.8} />
        </g>
      )}
    </svg>
  );
}
