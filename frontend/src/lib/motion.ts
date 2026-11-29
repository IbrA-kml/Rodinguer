/**
 * Coreografía de entrada del panel (Web Animations API).
 *
 * Solo anima `transform` y `opacity`, así que no mueve el layout. Con
 * `fill: 'backwards'` cada pieza espera ya en su primer fotograma durante su
 * retraso y, al terminar, vuelve a su estilo normal: nunca se queda en opacidad 0.
 */

/** Salida exponencial: arranca rápido y se posa suave. */
const EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';
/** Ligero rebote para que la matrícula "encaje". */
const SNAP = 'cubic-bezier(0.34, 1.4, 0.64, 1)';
const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function play(el: Element | null | undefined, keyframes: Keyframe[], delay: number, duration: number, easing = EXPO) {
  if (!el || typeof (el as HTMLElement).animate !== 'function') return;
  (el as HTMLElement).animate(keyframes, { delay, duration, easing, fill: 'backwards' });
}

const from = (transform: string): Keyframe[] => [
  { opacity: 0, transform },
  { opacity: 1, transform: 'none' },
];

/** Telemetría: cada barra crece desde 0 hasta su profundidad, rueda a rueda. */
function growBars(root: HTMLElement, start: number, duration: number) {
  root.querySelectorAll('.tire-tile').forEach((tile, i) =>
    tile
      .querySelectorAll('.tele-track > span')
      .forEach((bar, j) => play(bar, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], start + i * 30 + j * 20, duration)),
  );
}

/**
 * Entrada al llegar desde el login: el panel se monta pieza a pieza en ~750 ms,
 * con las animaciones solapadas. Se reproduce siempre, también con
 * `prefers-reduced-motion` (decisión del equipo): solo usa desplazamientos cortos.
 */
export function playLoginEntrance(root: HTMLElement) {
  const q = (s: string) => root.querySelector(s);
  // En una columna (≤ 1080 px) el visor entra desde abajo: desde la derecha haría scroll lateral.
  const stacked = window.matchMedia('(max-width: 1080px)').matches;

  // 0 ms · cabecera negra
  play(q('.app-header'), from('translateY(-20px)'), 0, 400);

  // 100 ms · matrícula y nombre del vehículo
  play(q('.plate-field'), from('translateY(8px) scale(0.95)'), 100, 380, SNAP);
  play(q('.vehicle-id'), from('translateY(8px) scale(0.95)'), 100, 380);
  play(q('.vehicle-actions'), from('translateY(8px)'), 160, 380);
  // La pegatina de servicio «se pega» con un pequeño giro (su reposo es rotate(-2.5deg)).
  play(q('.sticker'), [{ opacity: 0, transform: 'translateY(-6px) rotate(-9deg) scale(1.08)' }, { opacity: 1, transform: 'rotate(-2.5deg)' }], 220, 420, SNAP);
  // Móvil: la barra fija de acciones sube desde el borde inferior (en escritorio está oculta).
  play(q('.cta-mobile'), from('translateY(24px)'), 200, 420);

  // 180 ms · tarjeta amarilla; 260 ms · el neumático se posa sobre su esquina
  play(q('.tire-card'), from('translateY(32px)'), 180, 450);
  play(q('.tire-breakout'), from('translate(6px, -10px) rotate(-6deg)'), 260, 480);
  growBars(root, 280, 400);

  // 250 ms · visor negro; 400 ms · se enciende el contorno fluorescente
  play(q('.viewer'), from(stacked ? 'translateY(24px) scale(0.97)' : 'translateX(24px) scale(0.97)'), 250, 480);
  root.querySelectorAll('.diagram .body-glow, .diagram .body-outline').forEach((el) =>
    play(el, [{ opacity: 0 }, { opacity: 1 }], 400, 350, EASE),
  );
  root.querySelectorAll('.diagram .marker, .diagram .tire-glow').forEach((el, i) =>
    play(el, [{ opacity: 0 }, { opacity: 1 }], 440 + i * 30, 260, EASE),
  );

  // 340 ms+ · bolsa de trabajo y filas de daños, una tras otra (60 ms). El marco de la
  // tarjeta de daños llega justo antes para que las filas no floten en el vacío.
  play(q('.dmg-card'), from('translateY(16px)'), 300, 360);
  const cascade = [q('.work'), ...Array.from(root.querySelectorAll('.dmg')).slice(0, 6)];
  cascade.forEach((el, i) => play(el, from('translateY(16px)'), 340 + i * 60, 300));
}

/** Al cambiar de matrícula: versión corta (~350 ms) solo del contenido del vehículo. */
export function playVehicleSwitch(root: HTMLElement) {
  if (prefersReducedMotion()) return;
  const rise = from('translateY(10px)');
  play(root.querySelector('.plate-field'), from('scale(0.9)'), 0, 220, SNAP);
  play(root.querySelector('.vehicle-id'), rise, 30, 200, EASE);
  play(root.querySelector('.work'), rise, 50, 200, EASE);
  play(root.querySelector('.tire-card'), rise, 60, 220, EASE);
  play(root.querySelector('.viewer'), rise, 90, 220, EASE);
  play(root.querySelector('.dmg-card'), rise, 110, 200, EASE);
  root.querySelectorAll('.dmg').forEach((row, i) => play(row, rise, 130 + Math.min(i, 5) * 16, 160, EASE));
  growBars(root, 100, 320);
}
