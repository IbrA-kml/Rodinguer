import { chalkLoop } from '@/components/chalk/Chalk';
import { useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import type { Dano, TireAnalysis, TirePosition } from '@/data/types';
import { cx } from '@/lib/format';
import { IA_ID_OFFSET } from '@/lib/damageSources';
import { POSITION_LABEL, POSITIONS, lifeRatio, tireHealth } from '@/lib/tires';

/**
 * Esquema técnico del vehículo visto desde arriba (frente hacia arriba).
 * Izquierda = lado del conductor, igual que en ia360/CONTRATO.md.
 * Las zonas usan los nombres de `ia360/zonas.json`; los daños se colocan con su
 * (zona, u, v) siguiendo las convenciones del contrato.
 */

const W = 320;
const H = 460;
const L = 84; // borde izquierdo de la carrocería
const R = 236; // borde derecho
const SIDE = 16; // ancho de las piezas laterales (aletas, puertas)

type Box = { x: number; y: number; w: number; h: number; lateral?: boolean };

const ZONE_BOX: Record<string, Box> = {
  paragolpes_delantero_izq: { x: L, y: 22, w: 50, h: 26 },
  paragolpes_delantero_centro: { x: L + 50, y: 22, w: 52, h: 26 },
  paragolpes_delantero_dch: { x: R - 50, y: 22, w: 50, h: 26 },
  capo: { x: L + SIDE, y: 48, w: R - L - 2 * SIDE, h: 92 },
  aleta_delantera_izq: { x: L, y: 48, w: SIDE, h: 102, lateral: true },
  aleta_delantera_dch: { x: R - SIDE, y: 48, w: SIDE, h: 102, lateral: true },
  luna_delantera: { x: L + SIDE, y: 140, w: R - L - 2 * SIDE, h: 44 },
  techo: { x: L + SIDE, y: 184, w: R - L - 2 * SIDE, h: 112 },
  puerta_delantera_izq: { x: L, y: 150, w: SIDE, h: 88, lateral: true },
  puerta_delantera_dch: { x: R - SIDE, y: 150, w: SIDE, h: 88, lateral: true },
  puerta_trasera_izq: { x: L, y: 238, w: SIDE, h: 86, lateral: true },
  puerta_trasera_dch: { x: R - SIDE, y: 238, w: SIDE, h: 86, lateral: true },
  luna_trasera: { x: L + SIDE, y: 296, w: R - L - 2 * SIDE, h: 36 },
  porton: { x: L + SIDE, y: 332, w: R - L - 2 * SIDE, h: 72 },
  aleta_trasera_izq: { x: L, y: 324, w: SIDE, h: 80, lateral: true },
  aleta_trasera_dch: { x: R - SIDE, y: 324, w: SIDE, h: 80, lateral: true },
  paragolpes_trasero_izq: { x: L, y: 404, w: 50, h: 32 },
  paragolpes_trasero_centro: { x: L + 50, y: 404, w: 52, h: 32 },
  paragolpes_trasero_dch: { x: R - 50, y: 404, w: 50, h: 32 },
  retrovisor_izq: { x: L - 18, y: 150, w: 18, h: 14, lateral: true },
  retrovisor_dch: { x: R, y: 150, w: 18, h: 14, lateral: true },
};

/** Piezas que no tienen caja propia en el esquema: se colocan sobre la más cercana. */
const ZONE_ALIAS: Record<string, string> = {
  estribo_izq: 'puerta_delantera_izq',
  estribo_dch: 'puerta_delantera_dch',
  faro_izq: 'paragolpes_delantero_izq',
  faro_dch: 'paragolpes_delantero_dch',
  piloto_izq: 'paragolpes_trasero_izq',
  piloto_dch: 'paragolpes_trasero_dch',
};

const TIRE_BOX: Record<TirePosition, Box> = {
  front_left: { x: L - 22, y: 70, w: 20, h: 62 },
  front_right: { x: R + 2, y: 70, w: 20, h: 62 },
  rear_left: { x: L - 22, y: 330, w: 20, h: 62 },
  rear_right: { x: R + 2, y: 330, w: 20, h: 62 },
};
const LLANTA: Record<string, TirePosition> = {
  llanta_delantera_izq: 'front_left',
  llanta_delantera_dch: 'front_right',
  llanta_trasera_izq: 'rear_left',
  llanta_trasera_dch: 'rear_right',
};

/** Punto del daño en el esquema según las convenciones de CONTRATO.md. */
function damagePoint(d: Dano): { x: number; y: number } | null {
  const tire = LLANTA[d.zona];
  const b = tire ? TIRE_BOX[tire] : ZONE_BOX[ZONE_ALIAS[d.zona] ?? d.zona];
  if (!b) return null;
  const u = Math.min(1, Math.max(0, d.u));
  const v = Math.min(1, Math.max(0, d.v));
  if (b.lateral || tire) return { x: b.x + b.w / 2, y: b.y + u * b.h }; // u: delante -> detrás
  if (d.zona === 'capo' || d.zona === 'techo') return { x: b.x + u * b.w, y: b.y + v * b.h }; // v: delante -> detrás
  return { x: b.x + u * b.w, y: b.y + b.h / 2 }; // u: izquierda -> derecha
}

/** Esquema → (zona, u, v): l'invers de damagePoint, per deixar-hi un punt (danys que afegeix el client). */
export function pointToZone(x: number, y: number): { zona: string; u: number; v: number } | null {
  const inside = Object.entries(ZONE_BOX).filter(([, b]) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  // les peces laterals (portes, aletes) són primes: tenen prioritat sobre el capó o el sostre
  const hit = inside.find(([, b]) => b.lateral) ?? inside[0];
  if (!hit) return null;
  const [zona, b] = hit;
  const cl = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
  if (b.lateral) return { zona, u: cl((y - b.y) / b.h), v: 0.5 };
  if (zona === 'capo' || zona === 'techo') return { zona, u: cl((x - b.x) / b.w), v: cl((y - b.y) / b.h) };
  return { zona, u: cl((x - b.x) / b.w), v: 0.5 };
}

/** Punt (zona, u, v) a l'esquema (per pintar els danys que afegeix el client). */
export const zonePoint = (zona: string, u: number, v: number) => damagePoint({ zona, u, v } as Dano);

/** Zones on el client pot marcar un dany, amb el nom en català. */
export const MARKABLE_ZONES = (): [string, string][] => Object.keys(ZONE_BOX).map((z) => [z, zoneName(z)]);

export const ZONE_NAMES: Record<string, string> = {
  capo: 'Capó',
  techo: 'Sostre',
  porton: 'Porta del maleter',
  luna_delantera: 'Parabrisa',
  luna_trasera: 'Vidre posterior',
  paragolpes_delantero_izq: 'Para-xocs dav. esq.',
  paragolpes_delantero_centro: 'Para-xocs dav. centre',
  paragolpes_delantero_dch: 'Para-xocs dav. dret',
  paragolpes_trasero_izq: 'Para-xocs post. esq.',
  paragolpes_trasero_centro: 'Para-xocs post. centre',
  paragolpes_trasero_dch: 'Para-xocs post. dret',
  aleta_delantera_izq: 'Aleta dav. esq.',
  aleta_delantera_dch: 'Aleta dav. dreta',
  aleta_trasera_izq: 'Aleta post. esq.',
  aleta_trasera_dch: 'Aleta post. dreta',
  puerta_delantera_izq: 'Porta dav. esq.',
  puerta_delantera_dch: 'Porta dav. dreta',
  puerta_trasera_izq: 'Porta post. esq.',
  puerta_trasera_dch: 'Porta post. dreta',
  estribo_izq: 'Llindar esq.',
  estribo_dch: 'Llindar dret',
  retrovisor_izq: 'Retrovisor esq.',
  retrovisor_dch: 'Retrovisor dret',
  faro_izq: 'Far esq.',
  faro_dch: 'Far dret',
  piloto_izq: 'Pilot esq.',
  piloto_dch: 'Pilot dret',
  llanta_delantera_izq: 'Llanta dav. esq.',
  llanta_delantera_dch: 'Llanta dav. dreta',
  llanta_trasera_izq: 'Llanta post. esq.',
  llanta_trasera_dch: 'Llanta post. dreta',
};
export const zoneName = (z: string) => ZONE_NAMES[z] ?? POSITION_LABEL[z as TirePosition] ?? z.replace(/_/g, ' ');

const BODY_PATH = `M ${L + 34} 22 H ${R - 34} Q ${R} 22 ${R} 64 V 396 Q ${R} 436 ${R - 30} 436 H ${L + 30} Q ${L} 436 ${L} 396 V 64 Q ${L} 22 ${L + 34} 22 Z`;

function onActivate(fn: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fn();
    }
  };
}

export function VehicleDiagram({
  tires,
  danos,
  selectedTire,
  selectedDano,
  zoneFilter,
  hot,
  onHot,
  onSelectTire,
  onSelectDano,
  onSelectZone,
  clientPins = [],
  placing = false,
  onPlace,
}: {
  tires: Record<TirePosition, TireAnalysis>;
  danos: Dano[];
  selectedTire: TirePosition | null;
  selectedDano: number | null;
  zoneFilter: string | null;
  /** `d-<id>` o `t-<rueda>` resaltado desde la lista (o desde aquí hacia la lista). */
  hot: string | null;
  onHot: (key: string | null) => void;
  onSelectTire: (t: TirePosition) => void;
  onSelectDano: (id: number) => void;
  onSelectZone: (z: string | null) => void;
  /** Danys que ha afegit el client (punt lila amb vora discontínua). */
  clientPins?: { key: string; zona: string; u: number; v: number; label: string; draft?: boolean }[];
  /** Mode «marca el dany»: un clic (o deixar-hi el punt arrossegat) dona zona + posició. */
  placing?: boolean;
  onPlace?: (p: { zona: string; u: number; v: number }) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return pointToZone(p.x, p.y);
  };
  const place = (clientX: number, clientY: number) => {
    const hit = toSvg(clientX, clientY);
    if (hit) onPlace?.(hit);
  };
  const dropProps = onPlace
    ? {
        onDragOver: (e: DragEvent) => {
          if (!e.dataTransfer.types.includes('application/x-rodi-pin')) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDragOver(true);
        },
        onDragLeave: () => setDragOver(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setDragOver(false);
          place(e.clientX, e.clientY);
        },
      }
    : {};
  const damaged = new Set(danos.map((d) => ZONE_ALIAS[d.zona] ?? d.zona));
  const hover = (key: string) => ({
    onMouseEnter: () => onHot(key),
    onMouseLeave: () => onHot(null),
    onFocus: () => onHot(key),
    onBlur: () => onHot(null),
  });

  return (
    <svg
      ref={svgRef}
      className={cx('diagram', placing && 'is-placing', dragOver && 'is-drop')}
      viewBox={`0 0 ${W} ${H}`}
      role="group"
      aria-label="Esquema del vehicle vist des de dalt"
      {...dropProps}
    >
      <defs>
        {/* Rayat de tiza per a les peces amb danys (com qui ratlla la peça a la pissarra) */}
        <pattern id="dmg-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <path d="M0 0 V9" className="hatch-line" />
        </pattern>
        <clipPath id="body-clip">
          <path d={BODY_PATH} />
        </clipPath>
        {/* Halo fluorescente: el trazo desenfocado debajo del trazo nítido. */}
        <filter id="neon-edge" x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="neon-tire" x="-150%" y="-60%" width="400%" height="220%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="6" />
        </filter>
        <filter id="neon-pin" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Carrocería y zonas clicables */}
      {/* Huellas del coche al entrar en el box (viene de abajo: el morro mira arriba) */}
      <g className="tracks" aria-hidden>
        {(['front_left', 'front_right'] as const).map((p) => {
          const b = TIRE_BOX[p];
          const x = b.x + b.w / 2;
          return <path key={p} d={`M${x} ${b.y + 10} V${H + 400}`} />;
        })}
      </g>
      <path d={BODY_PATH} className="body" />
      <path d={BODY_PATH} className="body-glow" filter="url(#neon-edge)" />
      <g clipPath="url(#body-clip)">
        {Object.entries(ZONE_BOX)
          .filter(([z]) => !z.startsWith('retrovisor'))
          .map(([z, b]) => (
            <rect
              key={z}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              className={cx('zone', damaged.has(z) && 'has-damage', zoneFilter === z && 'is-active', z.startsWith('luna') && 'glass')}
              role="button"
              tabIndex={0}
              aria-pressed={zoneFilter === z}
              aria-label={`${zoneName(z)}${damaged.has(z) ? ', amb danys' : ''}`}
              onClick={() => onSelectZone(zoneFilter === z ? null : z)}
              onKeyDown={onActivate(() => onSelectZone(zoneFilter === z ? null : z))}
            >
              <title>{zoneName(z)}</title>
            </rect>
          ))}
      </g>
      {/* Contorno a mano: tiembla con el filtro de tiza compartido (ChalkDefs) */}
      <g filter="url(#chalk-boil)">
        <path d={BODY_PATH} className="body-outline" />
      </g>
      {(['retrovisor_izq', 'retrovisor_dch'] as const).map((z) => {
        const b = ZONE_BOX[z]!;
        return (
          <rect
            key={z}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={5}
            className={cx('zone mirror', damaged.has(z) && 'has-damage', zoneFilter === z && 'is-active')}
            role="button"
            tabIndex={0}
            aria-label={zoneName(z)}
            onClick={() => onSelectZone(zoneFilter === z ? null : z)}
            onKeyDown={onActivate(() => onSelectZone(zoneFilter === z ? null : z))}
          />
        );
      })}
      <text x={W / 2} y={16} className="dir-label" textAnchor="middle">
        davant
      </text>

      {/* Neumáticos */}
      {POSITIONS.map((p) => {
        const b = TIRE_BOX[p];
        const t = tires[p];
        const health = tireHealth(t.tread_depth);
        const life = lifeRatio(t.tread_depth);
        const left = p.endsWith('left');
        const pct = life == null ? '—' : `${Math.round(life * 100)}%`;
        return (
          <g
            key={p}
            className={cx('tire', `is-${health}`, selectedTire === p && 'is-selected', hot === `t-${p}` && 'is-hot')}
            role="button"
            tabIndex={0}
            aria-pressed={selectedTire === p}
            aria-label={`${POSITION_LABEL[p]}: ${life == null ? 'sense mesurar' : `${Math.round(life * 100)} % de vida útil`}`}
            onClick={() => onSelectTire(p)}
            onKeyDown={onActivate(() => onSelectTire(p))}
            {...hover(`t-${p}`)}
          >
            {/* Zona de toque: la rueda y su etiqueta de % */}
            <rect x={left ? b.x - 58 : b.x - 6} y={b.y - 6} width={b.w + 64} height={b.h + 12} rx={10} className="tire-hit" />
            {/* Halo que late en las ruedas a cambiar (rojo urgente, ámbar preventivo). */}
            <rect x={b.x - 2} y={b.y - 2} width={b.w + 4} height={b.h + 4} rx={8} className="tire-glow" filter="url(#neon-tire)" />
            <rect x={b.x - 4} y={b.y - 4} width={b.w + 8} height={b.h + 8} rx={8} className="tire-ring" />
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={6} className="tire-body" />
            {/* Rueda urgente: el mecánico la rodea con tiza roja */}
            {health === 'critical' && (
              <path
                d={chalkLoop(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 13, b.h / 2 + 12)}
                pathLength={1}
                className="chalk-ring"
                filter="url(#chalk-boil)"
              />
            )}
            <text
              x={left ? b.x - 10 : b.x + b.w + 10}
              y={b.y + b.h / 2 + 5}
              textAnchor={left ? 'end' : 'start'}
              className="tire-pct"
            >
              {pct}
            </text>
          </g>
        );
      })}

      {/* Daños 360° */}
      {danos.map((d, i) => {
        const pt = damagePoint(d);
        if (!pt) return null;
        return (
          <g
            key={d.id}
            className={cx(
              'marker',
              `is-${d.severidad}`,
              d.estado === 'pendiente_verificar' && 'is-pending',
              selectedDano === d.id && 'is-selected',
              hot === `d-${d.id}` && 'is-hot',
              d.id >= IA_ID_OFFSET && 'is-ia',
            )}
            role="button"
            tabIndex={0}
            aria-label={`${d.id >= IA_ID_OFFSET ? `IA ${d.id - IA_ID_OFFSET}` : `Dany ${d.id}`}: ${d.descripcion} a ${zoneName(d.zona)}`}
            onClick={() => onSelectDano(d.id)}
            onKeyDown={onActivate(() => onSelectDano(d.id))}
            {...hover(`d-${d.id}`)}
          >
            <circle cx={pt.x} cy={pt.y} r={14} className="marker-hit" />
            {/* Radar: dos anillos que se expanden sin parar, desfasados entre sí y entre pines. */}
            <circle cx={pt.x} cy={pt.y} r={8} className="marker-pulse" style={{ animationDelay: `${(i % 4) * 0.35}s` }} />
            <circle cx={pt.x} cy={pt.y} r={8} className="marker-pulse" style={{ animationDelay: `${(i % 4) * 0.35 + 0.8}s` }} />
            {/* Destello al resaltarlo desde la lista o al seleccionarlo. */}
            <circle cx={pt.x} cy={pt.y} r={8} className="marker-flash" />
            <circle cx={pt.x} cy={pt.y} r={8} className="marker-dot" filter="url(#neon-pin)" />
            <circle cx={pt.x} cy={pt.y} r={2.5} className="marker-core" />
          </g>
        );
      })}
      {/* Danys que ha afegit el client */}
      {clientPins.map((p) => {
        const pt = zonePoint(p.zona, p.u, p.v);
        if (!pt) return null;
        return (
          <g key={p.key} className={cx('client-pin', p.draft && 'is-draft', hot === p.key && 'is-hot')} aria-label={`Afegit pel client: ${p.label}`} {...hover(p.key)}>
            <circle cx={pt.x} cy={pt.y} r={11} className="client-pin-ring" />
            <circle cx={pt.x} cy={pt.y} r={5.5} className="client-pin-dot" />
          </g>
        );
      })}
      {/* Mode «marca el dany»: tota la carrosseria accepta el clic */}
      {placing && onPlace && (
        <rect
          x={0}
          y={0}
          width={W}
          height={H}
          className="place-capture"
          onPointerUp={(e: PointerEvent) => place(e.clientX, e.clientY)}
        />
      )}
    </svg>
  );
}
