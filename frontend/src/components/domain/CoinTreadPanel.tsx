import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Coins,
  Crosshair,
  FlaskConical,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Badge, Button } from '@/components/ui';
import type { TireDepth, TreadZoneKey } from '@/data/types';
import { cx, formatPercent } from '@/lib/format';
import {
  formatCoinWarning,
  formatTreadDepth,
  isMeasuredValue,
  LEGAL_MIN_DEPTH_MM,
  NOT_MEASURED_LABEL,
  NOT_READ_LABEL,
  TREAD_ZONE_LABEL,
  TREAD_ZONES,
  WARNING_DEPTH_MM,
} from '@/lib/tires';

export interface CoinTreadPanelProps {
  depth: TireDepth;
  /** Fitxers originals per zona per poder re-cridar `/tires/tread/coin` en ajustar `tread_line_y`. */
  zoneFiles: Partial<Record<TreadZoneKey, File>>;
  /** Vista prèvia immediata mentre s'està analitzant una foto nova. */
  zonePreviews?: Partial<Record<TreadZoneKey, string>>;
  measuringZone: TreadZoneKey | null;
  zoneErrors: Partial<Record<TreadZoneKey, string>>;
  onMeasureCoin: (zone: TreadZoneKey, file: File, treadLineY?: number) => Promise<void>;
}

type DepthColorTone = 'danger' | 'warning' | 'success' | 'neutral';

function depthTone(mm: number | null | undefined): { tone: DepthColorTone; label: string } {
  if (!isMeasuredValue(mm)) {
    return { tone: 'neutral', label: 'Pendent de mesurar' };
  }
  if (mm < LEGAL_MIN_DEPTH_MM) {
    return { tone: 'danger', label: `Per sota del mínim legal (< ${LEGAL_MIN_DEPTH_MM.toString().replace('.', ',')} mm)` };
  }
  if (mm < WARNING_DEPTH_MM) {
    return { tone: 'warning', label: `Recomanable canviar (${LEGAL_MIN_DEPTH_MM.toString().replace('.', ',')} – ${WARNING_DEPTH_MM.toString().replace('.', ',')} mm)` };
  }
  return { tone: 'success', label: `Estat correcte (≥ ${WARNING_DEPTH_MM.toString().replace('.', ',')} mm)` };
}

/** Guia visual compacta abans de fer o pujar la foto amb la moneda d'1 €. */
function CoinVisualInstruction() {
  return (
    <div className="coin-guide" role="note">
      <svg
        className="coin-guide-svg"
        viewBox="0 0 88 56"
        width="88"
        height="56"
        aria-hidden="true"
      >
        {/* Blocs de goma i solc */}
        <rect x="4" y="34" width="28" height="18" rx="3" fill="#22252a" />
        <rect x="56" y="34" width="28" height="18" rx="3" fill="#22252a" />
        <rect x="32" y="45" width="24" height="7" fill="#4b515a" />
        {/* Línia de la goma */}
        <line x1="2" y1="34" x2="86" y2="34" stroke="#f5c400" strokeWidth="1.8" strokeDasharray="4 2" />
        {/* Moneda d'1 € dreta dins del solc */}
        <circle cx="44" cy="28" r="16" fill="#d9dfe6" stroke="#b89212" strokeWidth="4" />
        <text x="44" y="32" textAnchor="middle" fontSize="11" fontWeight="700" fill="#17191c">
          1€
        </text>
      </svg>
      <div className="coin-guide-text">
        <strong>Mesura amb moneda d&apos;1 €</strong>
        <span>Posa una moneda d&apos;1 € dreta dins del solc i fes la foto de cara</span>
      </div>
    </div>
  );
}

export function CoinTreadPanel({
  depth,
  zoneFiles,
  zonePreviews,
  measuringZone,
  zoneErrors,
  onMeasureCoin,
}: CoinTreadPanelProps) {
  const [activeZone, setActiveZone] = useState<TreadZoneKey>('inner');
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [pendingLineY, setPendingLineY] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);

  const zoneData = depth.coinZones?.[activeZone];
  const zoneFile = zoneFiles[activeZone];
  const isMeasuring = measuringZone === activeZone;
  const zoneError = zoneErrors[activeZone];

  const photoUrl = zonePreviews?.[activeZone] ?? zoneData?.photoUrl;
  const displayDepthMm = zoneData ? zoneData.depthMm : depth[activeZone];
  const toneInfo = depthTone(displayDepthMm);

  // Reinicia dimensions naturals quan canvia la foto o zona activa.
  useEffect(() => {
    setPendingLineY(null);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    } else {
      setNaturalSize(null);
    }
  }, [photoUrl, activeZone]);

  const handleFileChange = async (file: File) => {
    setPendingLineY(null);
    await onMeasureCoin(activeZone, file);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = async (e: PointerEvent<HTMLDivElement>) => {
    const down = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!down || isMeasuring || !zoneFile) return;

    // Ignora arrossegaments (p. ex. scroll vertical en mòbil).
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 10) return;

    const img = imgRef.current;
    if (!img || !img.naturalHeight) return;
    const rect = img.getBoundingClientRect();
    if (rect.height <= 0) return;

    const relY = (e.clientY - rect.top) / rect.height;
    const clampedRelY = Math.max(0, Math.min(1, relY));
    const pixelY = Math.round(clampedRelY * img.naturalHeight);

    setPendingLineY(pixelY);
    try {
      await onMeasureCoin(activeZone, zoneFile, pixelY);
    } finally {
      setPendingLineY(null);
    }
  };

  const strokeScale = naturalSize ? Math.max(2, Math.max(naturalSize.width, naturalSize.height) * 0.004) : 3;
  const fontSizeSvg = naturalSize ? Math.max(13, Math.round(Math.max(naturalSize.width, naturalSize.height) * 0.024)) : 18;
  const activeLineY = pendingLineY ?? zoneData?.treadLineY ?? null;
  const isManualLine = pendingLineY !== null || zoneData?.lineSource === 'manual';
  const lineColor = isManualLine ? '#38bdf8' : '#f5c400';

  return (
    <div className="coin-panel">
      <CoinVisualInstruction />

      {/* Selector de les 3 zones (Interior, Central, Exterior) */}
      <div className="coin-zones-grid" role="tablist" aria-label="Zones de mesura amb moneda d'1 €">
        {TREAD_ZONES.map((z) => {
          const zCoin = depth.coinZones?.[z];
          const mm = zCoin ? zCoin.depthMm : depth[z];
          const zTone = depthTone(mm);
          const busy = measuringZone === z;
          return (
            <button
              key={z}
              type="button"
              role="tab"
              aria-selected={activeZone === z}
              className={cx('coin-zone-tab', `tone-${zTone.tone}`, activeZone === z && 'is-active')}
              onClick={() => setActiveZone(z)}
            >
              <span className="coin-zone-tab-head">
                <span>{TREAD_ZONE_LABEL[z]}</span>
                {busy ? (
                  <Loader2 size={13} className="spin" aria-hidden />
                ) : zCoin?.photoUrl ? (
                  <CheckCircle2 size={13} aria-hidden />
                ) : (
                  <Camera size={13} aria-hidden />
                )}
              </span>
              <strong className="mono">{formatTreadDepth(mm)}</strong>
              {zCoin?.source === 'simulated' && <span className="coin-zone-sim">Simulat</span>}
            </button>
          );
        })}
      </div>

      {/* Panell actiu de la zona seleccionada */}
      <div className="coin-active-zone">
        <div className="row-between wrap" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <strong style={{ fontSize: 13 }}>
              Zona {TREAD_ZONE_LABEL[activeZone]}
            </strong>
            {zoneData?.source === 'simulated' && (
              <Badge tone="warning" icon={<FlaskConical size={11} />}>
                Dades simulades
              </Badge>
            )}
            {zoneData?.lineSource && (
              <Badge tone={zoneData.lineSource === 'manual' ? 'info' : 'outline'}>
                Línia {zoneData.lineSource === 'manual' ? 'manual' : 'automàtica'}
              </Badge>
            )}
          </div>
          <div className="row" style={{ gap: 6 }}>
            {zoneData?.lineSource === 'manual' && zoneFile && (
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw />}
                disabled={isMeasuring}
                onClick={() => onMeasureCoin(activeZone, zoneFile)}
              >
                Auto
              </Button>
            )}
            <Button
              variant={photoUrl ? 'secondary' : 'dark'}
              size="sm"
              loading={isMeasuring}
              icon={photoUrl ? <RefreshCw /> : <Camera />}
              onClick={() => fileInputRef.current?.click()}
            >
              {isMeasuring
                ? 'Mesurant…'
                : photoUrl
                  ? `Repetir foto (${TREAD_ZONE_LABEL[activeZone]})`
                  : `Pujar foto (${TREAD_ZONE_LABEL[activeZone]})`}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileChange(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Lectura gran en mm amb codi de colors */}
        <div className={cx('coin-depth-hero', `tone-${toneInfo.tone}`)}>
          <div>
            <span className="coin-depth-caption">Profunditat {TREAD_ZONE_LABEL[activeZone].toLowerCase()}</span>
            <div className="coin-depth-value mono">
              {isMeasuredValue(displayDepthMm) ? formatTreadDepth(displayDepthMm) : NOT_MEASURED_LABEL}
            </div>
            <span className="coin-depth-status">{toneInfo.label}</span>
          </div>
          {zoneData && (
            <dl className="coin-meta-mini">
              <div>
                <dt>Confiança</dt>
                <dd className="mono">
                  {zoneData.confidence !== null ? formatPercent(zoneData.confidence) : NOT_READ_LABEL}
                </dd>
              </div>
              <div>
                <dt>Escala</dt>
                <dd className="mono">
                  {zoneData.mmPerPx !== null ? `${zoneData.mmPerPx.toFixed(4)} mm/px` : NOT_READ_LABEL}
                </dd>
              </div>
              <div>
                <dt>Moneda</dt>
                <dd>{zoneData.coin ? 'Detectada' : NOT_READ_LABEL}</dd>
              </div>
            </dl>
          )}
        </div>

        {zoneError && (
          <div className="tire-alert is-error" role="alert">
            <AlertTriangle size={15} aria-hidden />
            <div>
              <strong>Error en mesurar amb moneda d&apos;1 €</strong>
              <p>{zoneError}</p>
            </div>
          </div>
        )}

        {/* Foto amb overlay SVG alineat a naturalWidth × naturalHeight i toc per ajustar tread_line_y */}
        {photoUrl ? (
          <div className="stack" style={{ gap: 8 }}>
            <div className="coin-stage-wrap">
              <div
                className={cx('coin-stage', (!zoneFile || isMeasuring) && 'is-readonly')}
                onPointerDown={handlePointerDown}
                onPointerUp={(e) => void handlePointerUp(e)}
                role={zoneFile ? 'button' : undefined}
                tabIndex={zoneFile ? 0 : undefined}
                aria-label={
                  zoneFile
                    ? `Foto de la zona ${TREAD_ZONE_LABEL[activeZone]}. Toca o clica sobre la imatge per marcar la línia de la goma.`
                    : `Foto de la zona ${TREAD_ZONE_LABEL[activeZone]}`
                }
              >
                <img
                  key={photoUrl}
                  ref={imgRef}
                  src={photoUrl}
                  alt={`Mesura amb moneda d'1 € — zona ${TREAD_ZONE_LABEL[activeZone]}`}
                  draggable={false}
                  onLoad={(e) => {
                    setNaturalSize({
                      width: e.currentTarget.naturalWidth,
                      height: e.currentTarget.naturalHeight,
                    });
                  }}
                />

                {naturalSize && (
                  <svg
                    className="coin-overlay"
                    viewBox={`0 0 ${naturalSize.width} ${naturalSize.height}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {/* Cercle de la moneda d'1 € */}
                    {zoneData?.coin && (
                      <g>
                        <circle
                          cx={zoneData.coin[0]}
                          cy={zoneData.coin[1]}
                          r={zoneData.coin[2]}
                          fill="rgba(245, 196, 0, 0.14)"
                          stroke="rgba(23, 25, 28, 0.85)"
                          strokeWidth={strokeScale * 2}
                        />
                        <circle
                          cx={zoneData.coin[0]}
                          cy={zoneData.coin[1]}
                          r={zoneData.coin[2]}
                          fill="none"
                          stroke="#f5c400"
                          strokeWidth={strokeScale}
                        />
                        <circle
                          cx={zoneData.coin[0]}
                          cy={zoneData.coin[1]}
                          r={strokeScale * 1.4}
                          fill="#f5c400"
                          stroke="#17191c"
                          strokeWidth={strokeScale * 0.6}
                        />
                        {(() => {
                          const [cxPos, cyPos, r] = zoneData.coin;
                          const labelW = fontSizeSvg * 6.4;
                          const labelH = fontSizeSvg * 1.55;
                          const lx = Math.max(
                            6,
                            Math.min(naturalSize.width - labelW - 6, cxPos - labelW / 2),
                          );
                          const ly = Math.max(6, cyPos - r - labelH - 6);
                          return (
                            <g>
                              <rect
                                x={lx}
                                y={ly}
                                width={labelW}
                                height={labelH}
                                rx={fontSizeSvg * 0.35}
                                fill="rgba(23, 25, 28, 0.88)"
                              />
                              <text
                                x={lx + labelW / 2}
                                y={ly + labelH * 0.72}
                                textAnchor="middle"
                                fontSize={fontSizeSvg * 0.82}
                                fontWeight="650"
                                fill="#f5c400"
                              >
                                Moneda 1 €
                              </text>
                            </g>
                          );
                        })()}
                      </g>
                    )}

                    {/* Línia horitzontal de la goma */}
                    {activeLineY !== null && (
                      <g>
                        <line
                          x1={0}
                          y1={activeLineY}
                          x2={naturalSize.width}
                          y2={activeLineY}
                          stroke="rgba(23, 25, 28, 0.9)"
                          strokeWidth={strokeScale * 2.2}
                        />
                        <line
                          x1={0}
                          y1={activeLineY}
                          x2={naturalSize.width}
                          y2={activeLineY}
                          stroke={lineColor}
                          strokeWidth={strokeScale * 1.15}
                          strokeDasharray={pendingLineY !== null ? `${strokeScale * 3} ${strokeScale * 2}` : undefined}
                        />
                        {(() => {
                          const text =
                            pendingLineY !== null
                              ? 'Recalculant…'
                              : isManualLine
                                ? 'Línia goma · Manual'
                                : 'Línia goma · Auto';
                          const labelW = fontSizeSvg * 10.6;
                          const labelH = fontSizeSvg * 1.55;
                          const ly =
                            activeLineY - labelH - 8 > 6
                              ? activeLineY - labelH - 8
                              : Math.min(naturalSize.height - labelH - 6, activeLineY + 8);
                          return (
                            <g>
                              <rect
                                x={10}
                                y={ly}
                                width={labelW}
                                height={labelH}
                                rx={fontSizeSvg * 0.35}
                                fill="rgba(23, 25, 28, 0.9)"
                              />
                              <text
                                x={10 + labelW / 2}
                                y={ly + labelH * 0.72}
                                textAnchor="middle"
                                fontSize={fontSizeSvg * 0.8}
                                fontWeight="650"
                                fill={lineColor}
                              >
                                {text}
                              </text>
                            </g>
                          );
                        })()}
                      </g>
                    )}
                  </svg>
                )}

                {isMeasuring && (
                  <div className="coin-stage-loading" aria-live="polite">
                    <Loader2 className="spin" size={20} aria-hidden />
                    <span>Calculant profunditat…</span>
                  </div>
                )}
              </div>
            </div>

            {zoneFile && (
              <div className={cx('coin-tap-hint', displayDepthMm === null && 'is-urgent')}>
                <Crosshair size={14} aria-hidden />
                <span>
                  {displayDepthMm === null
                    ? "No s'ha pogut mesurar automàticament. Toca o clica sobre la foto a l'altura de la línia de la goma."
                    : 'Si la línia de la goma no coincideix, toca o clica sobre la foto per recol·locar-la.'}
                </span>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="coin-drop-empty"
            disabled={isMeasuring}
            onClick={() => fileInputRef.current?.click()}
          >
            <Coins size={24} aria-hidden />
            <strong>Fes o puja la foto de la zona {TREAD_ZONE_LABEL[activeZone].toLowerCase()}</strong>
            <span>Posa la moneda d&apos;1 € dreta dins del solc i dispara ben de cara</span>
          </button>
        )}

        {/* Warnings accionables en català */}
        {zoneData && zoneData.warnings.length > 0 && (
          <div className="tire-alert is-warning" role="status">
            <AlertTriangle size={15} aria-hidden />
            <div>
              <strong>Consells per millorar la mesura</strong>
              <ul className="tire-alert-list">
                {zoneData.warnings.map((w, idx) => {
                  const formatted = formatCoinWarning(w);
                  return (
                    <li key={`${idx}-${w}`}>
                      {formatted.advice}
                      {formatted.mapped && formatted.raw !== formatted.advice && (
                        <span className="subtle"> ({formatted.raw})</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
