import { useId } from 'react';
import { cx } from '@/lib/format';

export type MascotState = 'idle' | 'alert' | 'talking';

const TIRE = '#2C3036';
const TIRE_IN = '#1E2024';
const FACE = '#F2F4F7';
const FACE_SHADE = '#DCE1E7';
const LID = '#2C3036';
const WHITE = '#FFFFFF';
const INK = '#111214';
const YELLOW = '#FFD100';
const YELLOW_DEEP = '#E8BD00';

/* Ojos: dos óvalos que se tocan en el centro. */
const EYE = { rx: 10, ry: 11.5, y: 53, l: 40, r: 60 };

/**
 * Mascota de Rodi Vision en estilo plano, sin contornos: solo rellenos.
 * Un neumático con cara blanca, gorra amarilla y ojos grandes.
 * Solo las formas pintadas reciben clics; el hueco transparente deja pasar el ratón.
 */
export function RodiMascot({ state = 'idle', size = 56, className }: { state?: MascotState; size?: number; className?: string }) {
  const alert = state === 'alert';
  const talking = state === 'talking';
  const lidClip = `lid${useId().replace(/:/g, '')}`;
  return (
    <svg
      className={cx('mascot', `mascot-${state}`, className)}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      stroke="none"
      aria-hidden
      focusable="false"
    >
      <g className="mascot-body">
        {/* Neumático: banda exterior y flanco con un tono más oscuro */}
        <circle cx="50" cy="57" r="40" fill={TIRE} />
        <circle cx="50" cy="57" r="34" fill={TIRE_IN} />

        {/* Cara: la llanta, blanca con un matiz para que los ojos destaquen */}
        <circle cx="50" cy="58" r="28" fill={FACE} />

        {/* Cejas en píldora */}
        <g fill={TIRE}>
          {alert ? (
            <>
              <rect x="32" y="31.5" width="13" height="4.4" rx="2.2" transform="rotate(-18 38.5 33.7)" />
              <rect x="55" y="31.5" width="13" height="4.4" rx="2.2" transform="rotate(18 61.5 33.7)" />
            </>
          ) : (
            <>
              <rect x="33" y="37" width="12" height="4.2" rx="2.1" transform="rotate(-5 39 39.1)" />
              <rect x="55" y="37" width="12" height="4.2" rx="2.1" transform="rotate(5 61 39.1)" />
            </>
          )}
        </g>

        {/* Ojos: sombra tonal debajo, blanco, pupila y un único brillo */}
        <ellipse cx={EYE.l} cy={EYE.y + 2} rx={EYE.rx} ry={EYE.ry} fill={FACE_SHADE} />
        <ellipse cx={EYE.r} cy={EYE.y + 2} rx={EYE.rx} ry={EYE.ry} fill={FACE_SHADE} />
        <g className="mascot-eyes">
          <ellipse cx={EYE.l} cy={EYE.y} rx={EYE.rx} ry={EYE.ry} fill={WHITE} />
          <ellipse cx={EYE.r} cy={EYE.y} rx={EYE.rx} ry={EYE.ry} fill={WHITE} />
          {alert ? (
            <>
              <circle cx={EYE.l + 1} cy={EYE.y - 1} r="3.8" fill={INK} />
              <circle cx={EYE.r - 1} cy={EYE.y - 1} r="3.8" fill={INK} />
              <circle cx={EYE.l + 2.3} cy={EYE.y - 2.4} r="1.3" fill={WHITE} />
              <circle cx={EYE.r + 0.3} cy={EYE.y - 2.4} r="1.3" fill={WHITE} />
            </>
          ) : (
            <>
              <circle cx={EYE.l + 1.5} cy={EYE.y + 1.5} r="5.6" fill={INK} />
              <circle cx={EYE.r - 1.5} cy={EYE.y + (talking ? 3 : 1.5)} r="5.6" fill={INK} />
              <circle cx={EYE.l + 3.5} cy={EYE.y - 0.6} r="2" fill={WHITE} />
              <circle cx={EYE.r + 0.5} cy={EYE.y + (talking ? 0.9 : -0.6)} r="2" fill={WHITE} />
            </>
          )}
          {/* Hablando: medio párpado sobre el ojo derecho, recortado al ojo */}
          {talking && (
            <>
              <clipPath id={lidClip}>
                <ellipse cx={EYE.r} cy={EYE.y} rx={EYE.rx} ry={EYE.ry} />
              </clipPath>
              <rect x={EYE.r - EYE.rx} y={EYE.y - EYE.ry} width={EYE.rx * 2} height={EYE.ry * 0.95} fill={LID} clipPath={`url(#${lidClip})`} />
            </>
          )}
        </g>

        {/* Boca */}
        {alert ? (
          <ellipse cx="50" cy="74.5" rx="3.2" ry="3.8" fill={TIRE_IN} />
        ) : talking ? (
          <path className="mascot-mouth" d="M42 70 C42.5 80.5 57.5 80.5 58 70 C53 71.6 47 71.6 42 70 Z" fill={TIRE_IN} />
        ) : (
          <path d="M42.5 70.5 C44.5 78 55.5 78 57.5 70.5 C52.5 72 47.5 72 42.5 70.5 Z" fill={TIRE_IN} />
        )}

        {/* Gorra: cúpula y visera */}
        <path d="M30 22 C30 11 39 5 50 5 C61 5 70 11 70 22 Z" fill={YELLOW} />
        <rect x="46" y="18" width="40" height="6.5" rx="3.25" fill={YELLOW_DEEP} />
      </g>

      {/* Alerta: «!» en una píldora amarilla, encima de la gorra */}
      {alert && (
        <g className="mascot-badge">
          <rect x="78" y="-10" width="18" height="29" rx="9" fill={YELLOW} />
          <rect x="84.25" y="-5" width="5.5" height="12" rx="2.75" fill={INK} />
          <circle cx="87" cy="12.5" r="3" fill={INK} />
        </g>
      )}
    </svg>
  );
}
