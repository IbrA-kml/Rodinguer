import { Box, Maximize2, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { VEHICLE_PART_LABEL, VEHICLE_PARTS } from '@/data/labels';
import type { VehiclePart } from '@/data/types';
import { cx } from '@/lib/format';
import { PART_ZONES, zoneCenter } from './partLayout';
import type { VehicleViewerProps, ViewerMarker } from './types';

/**
 * Visor del vehículo.
 *
 * FASE ACTUAL: espacio reservado para el futuro coche Low Poly blanco en 3D.
 * Mientras no haya GLB se muestra un esquema cenital 2D que ya permite
 * seleccionar piezas y marcadores, con el mismo contrato de props.
 *
 * Para integrar el 3D: crear `VehicleViewer3D.tsx` (Three.js + GLTFLoader +
 * OrbitControls para rotación y zoom) que implemente VehicleViewerProps y
 * devolverlo aquí cuando `modelUrl` exista. Timamfaya no necesita cambios.
 */
export function VehicleViewer(props: VehicleViewerProps) {
  // if (props.modelUrl) return <VehicleViewer3D {...props} />;
  return <SchematicViewer {...props} />;
}

const MARKER_OFFSETS: Array<[number, number]> = [
  [0, 0],
  [11, 8],
  [-11, 8],
  [0, -12],
];

function SchematicViewer({
  markers,
  selectedMarkerId,
  selectedPart,
  onMarkerSelect,
  onPartSelect,
  className,
}: VehicleViewerProps) {
  const damagedParts = new Set(markers.filter((m) => !m.dimmed).map((m) => m.part));
  const byPart = new Map<VehiclePart, ViewerMarker[]>();
  markers.forEach((m) => byPart.set(m.part, [...(byPart.get(m.part) ?? []), m]));

  return (
    <div className={cx('viewer', className)}>
      <div className="viewer-top">
        <span className="viewer-chip">
          <Box size={14} aria-hidden />
          Modelo 3D pendiente de integrar
        </span>
        <span className="viewer-hint">Vista esquemática provisional</span>
      </div>

      <div className="viewer-stage">
        <svg
          viewBox="0 0 220 420"
          className="viewer-svg"
          role="group"
          aria-label="Esquema del vehículo. Selecciona una pieza o un marcador."
        >
          <defs>
            <filter id="viewer-shadow" x="-20%" y="-10%" width="140%" height="120%">
              <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#17191C" floodOpacity="0.12" />
            </filter>
          </defs>

          {/* Ruedas */}
          {[
            [30, 66],
            [178, 66],
            [30, 300],
            [178, 300],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={12} height={46} rx={4} className="viewer-wheel" />
          ))}

          {/* Carrocería */}
          <rect x={40} y={14} width={140} height={372} rx={46} className="viewer-body" filter="url(#viewer-shadow)" />

          {/* Piezas seleccionables */}
          {VEHICLE_PARTS.map((part) => {
            const z = PART_ZONES[part];
            const selected = selectedPart === part;
            return (
              <rect
                key={part}
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx={z.r ?? 4}
                className={cx('viewer-part', damagedParts.has(part) && 'is-damaged', selected && 'is-selected')}
                tabIndex={0}
                role="button"
                aria-pressed={selected}
                aria-label={VEHICLE_PART_LABEL[part]}
                onClick={() => onPartSelect?.(selected ? null : part)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPartSelect?.(selected ? null : part);
                  }
                }}
              >
                <title>{VEHICLE_PART_LABEL[part]}</title>
              </rect>
            );
          })}

          {/* Marcadores de daños */}
          {[...byPart.entries()].flatMap(([part, list]) => {
            const { cx: x0, cy: y0 } = zoneCenter(part);
            return list.map((m, i) => {
              const [dx, dy] = MARKER_OFFSETS[i % MARKER_OFFSETS.length]!;
              const selected = selectedMarkerId === m.id;
              return (
                <g
                  key={m.id}
                  className={cx('viewer-marker', `sev-${m.severity}`, selected && 'is-selected', m.dimmed && 'is-dimmed')}
                  transform={`translate(${x0 + dx} ${y0 + dy})`}
                  tabIndex={0}
                  role="button"
                  aria-pressed={selected}
                  aria-label={m.label}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkerSelect?.(m.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onMarkerSelect?.(m.id);
                    }
                  }}
                >
                  <title>{m.label}</title>
                  {selected && <circle r={13} className="marker-halo" />}
                  <circle r={8} className="marker-dot" />
                  <circle r={2.6} className="marker-core" />
                </g>
              );
            });
          })}

          <text x={110} y={9} textAnchor="middle" className="viewer-axis">
            FRONTAL
          </text>
          <text x={110} y={414} textAnchor="middle" className="viewer-axis">
            TRASERA
          </text>
        </svg>
      </div>

      <div className="viewer-controls" aria-label="Controles del visor 3D (disponibles con el modelo 3D)">
        {[
          { icon: RotateCw, label: 'Rotar' },
          { icon: ZoomIn, label: 'Acercar' },
          { icon: ZoomOut, label: 'Alejar' },
          { icon: Maximize2, label: 'Centrar' },
        ].map(({ icon: Icon, label }) => (
          <button key={label} className="icon-btn" disabled aria-label={`${label} (disponible con el modelo 3D)`} title={`${label} · disponible con el modelo 3D`}>
            <Icon />
          </button>
        ))}
      </div>
    </div>
  );
}
