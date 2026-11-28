/**
 * Coreografía de entrada del panel (Web Animations API).
 *
 * Solo anima `transform` y `opacity`, así que no mueve el layout. Con
 * `prefers-reduced-motion: reduce` no se anima nada: todo aparece en su sitio.
 */

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
/** Ligero rebote para que la matrícula "encaje". */
const SNAP = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

const RISE: Keyframe[] = [
  { opacity: 0, transform: 'translateY(10px)' },
  { opacity: 1, transform: 'none' },
];

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function play(el: Element | null, keyframes: Keyframe[], delay: number, duration: number, easing = EASE) {
  if (!el || !(el instanceof HTMLElement) || typeof el.animate !== 'function') return;
  // fill "backwards": el elemento está en el primer fotograma durante el retraso, sin parpadeo.
  el.animate(keyframes, { delay, duration, easing, fill: 'backwards' });
}

/**
 * Entrada tras el login (`withHeader`: la cabecera baja) o al cambiar de matrícula
 * (solo el contenido del vehículo). Unos 350 ms en total; las barras de dibujo
 * crecen un poco más despacio para que se lean.
 */
export function playEntrance(root: HTMLElement, withHeader: boolean) {
  if (prefersReducedMotion()) return;
  const t0 = withHeader ? 60 : 0;

  if (withHeader) {
    play(root.querySelector('.app-header'), [{ transform: 'translateY(-100%)' }, { transform: 'none' }], 0, 220);
  }
  play(
    root.querySelector('.plate-field'),
    [
      { opacity: 0, transform: 'scale(0.9)' },
      { opacity: 1, transform: 'none' },
    ],
    t0,
    220,
    SNAP,
  );
  play(root.querySelector('.vehicle-id'), RISE, t0 + 30, 200);
  play(root.querySelector('.tire-card'), RISE, t0 + 60, 220);
  play(root.querySelector('.viewer'), RISE, t0 + 90, 220);
  play(root.querySelector('.dmg-card'), RISE, t0 + 110, 200);
  root.querySelectorAll('.dmg').forEach((row, i) => play(row, RISE, t0 + 130 + Math.min(i, 5) * 16, 160));

  // Telemetría: cada barra crece desde 0 hasta su profundidad, rueda a rueda.
  root.querySelectorAll('.tire-tile').forEach((tile, i) =>
    tile
      .querySelectorAll('.tele-track > span')
      .forEach((bar, j) => play(bar, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], t0 + 100 + i * 30 + j * 20, 420)),
  );
}
