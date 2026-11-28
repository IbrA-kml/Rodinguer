import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Coins,
  Copy,
  Edit3,
  FlaskConical,
  Gauge,
  RefreshCw,
  Ruler,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ManualTreadInput } from '@/api/tires';
import { Badge, Button, Input, Photo } from '@/components/ui';
import { TIRE_POSITION_LABEL, TIRE_POSITION_SHORT } from '@/data/labels';
import type { Tire, TreadZoneKey } from '@/data/types';
import { cx, formatPercent } from '@/lib/format';
import {
  formatDotWithDate,
  formatLoadIndex,
  formatReviewReason,
  formatSidewallValue,
  formatSpeedCode,
  formatTireBrandModel,
  formatTreadMethod,
  hasAnyDepth,
  irregularWear,
  isMeasuredValue,
  isTireSimulated,
  NOT_MEASURED_LABEL,
  NOT_READ_LABEL,
  tireStatus,
  TREAD_ZONE_LABEL,
  TREAD_ZONES,
} from '@/lib/tires';
import { CoinTreadPanel } from './CoinTreadPanel';
import { TireStatusBadge } from './StatusBadges';
import { TreadDepthBars } from './TireCard';

export interface SidewallFeedback {
  message: string;
  warnings: string[];
}

export interface TireCaptureCardProps {
  tire: Tire;
  analyzingSidewall: boolean;
  correctingSidewall: boolean;
  savingTread: boolean;
  measuringCoinZone: TreadZoneKey | null;
  sidewallError: SidewallFeedback | null;
  treadError: string | null;
  coinZoneErrors: Partial<Record<TreadZoneKey, string>>;
  coinZoneFiles: Partial<Record<TreadZoneKey, File>>;
  coinZonePreviews: Partial<Record<TreadZoneKey, string>>;
  onAnalyzeSidewall: (file: File) => Promise<void>;
  onCorrectSidewall: (text: string) => Promise<{ ok: boolean; error?: string; warnings: string[] }>;
  onSubmitManualTread: (input: ManualTreadInput) => Promise<{ ok: boolean; error?: string }>;
  onMeasureCoin: (zone: TreadZoneKey, file: File, treadLineY?: number) => Promise<void>;
  onCopySidewallToAll?: () => void;
}

type TreadMode = 'coin' | 'manual';

function toDraftString(value: number | null | undefined): string {
  return isMeasuredValue(value) ? String(value) : '';
}

function parseOptionalMm(raw: string): { value: number | null; invalid: boolean } {
  const clean = raw.trim().replace(',', '.');
  if (clean === '') return { value: null, invalid: false };
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return { value: null, invalid: true };
  return { value: num, invalid: false };
}

function defaultManualText(tire: Tire): string {
  if (tire.analysis?.rawText) return tire.analysis.rawText;
  if (!tire.size) return '';
  const suffix = [
    isMeasuredValue(tire.loadIndex) ? String(tire.loadIndex) : '',
    tire.speedCode ?? '',
  ]
    .filter(Boolean)
    .join('');
  return suffix ? `${tire.size} ${suffix}` : tire.size;
}

export function TireCaptureCard({
  tire,
  analyzingSidewall,
  correctingSidewall,
  savingTread,
  measuringCoinZone,
  sidewallError,
  treadError,
  coinZoneErrors,
  coinZoneFiles,
  coinZonePreviews,
  onAnalyzeSidewall,
  onCorrectSidewall,
  onSubmitManualTread,
  onMeasureCoin,
  onCopySidewallToAll,
}: TireCaptureCardProps) {
  const sidewallInputRef = useRef<HTMLInputElement>(null);

  const [manualOpen, setManualOpen] = useState(tire.size === null);
  const [manualText, setManualText] = useState(() => defaultManualText(tire));
  const [manualFeedback, setManualFeedback] = useState<{
    error?: string;
    warnings: string[];
    success?: string;
  } | null>(null);

  const [treadMode, setTreadMode] = useState<TreadMode>(() => {
    if (tire.depth.method === 'coin_reference' || Object.keys(tire.depth.coinZones ?? {}).length > 0) {
      return 'coin';
    }
    if (hasAnyDepth(tire.depth) && tire.depth.method === 'manual_gauge') {
      return 'manual';
    }
    return 'coin';
  });

  const [depthDraft, setDepthDraft] = useState<Record<TreadZoneKey, string>>(() => ({
    inner: toDraftString(tire.depth.inner),
    center: toDraftString(tire.depth.center),
    outer: toDraftString(tire.depth.outer),
  }));
  const [localDepthValidationError, setLocalDepthValidationError] = useState<string | null>(null);

  // Manté el formulari de correcció obert automàticament si la mida queda a null.
  useEffect(() => {
    if (tire.size === null) {
      setManualOpen(true);
    }
  }, [tire.size]);

  // Sincronitza els inputs del profundímetre quan canvien els valors registrats del pneumàtic.
  useEffect(() => {
    setDepthDraft({
      inner: toDraftString(tire.depth.inner),
      center: toDraftString(tire.depth.center),
      outer: toDraftString(tire.depth.outer),
    });
  }, [tire.depth.inner, tire.depth.center, tire.depth.outer]);

  const status = tireStatus(tire);
  const simulated = isTireSimulated(tire);
  const analysis = tire.analysis;
  const requiresReview = Boolean(analysis?.requiresReview) || (analysis?.reviewReasons?.length ?? 0) > 0;
  const reviewReasons = analysis?.reviewReasons ?? [];
  const irregular = irregularWear(tire.depth);

  const depthDraftDirty =
    depthDraft.inner !== toDraftString(tire.depth.inner) ||
    depthDraft.center !== toDraftString(tire.depth.center) ||
    depthDraft.outer !== toDraftString(tire.depth.outer);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) {
      setManualFeedback({ error: 'Escriu una mida de pneumàtic (ex.: 205/55 R16 91V).', warnings: [] });
      return;
    }
    setManualFeedback(null);
    const res = await onCorrectSidewall(trimmed);
    if (!res.ok) {
      setManualFeedback({ error: res.error, warnings: res.warnings });
    } else {
      setManualFeedback({
        warnings: res.warnings,
        success: res.warnings.length
          ? 'Mida validada i aplicada amb avisos del parser.'
          : 'Mida validada i aplicada correctament.',
      });
    }
  };

  const handleManualTreadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const inner = parseOptionalMm(depthDraft.inner);
    const center = parseOptionalMm(depthDraft.center);
    const outer = parseOptionalMm(depthDraft.outer);
    if (inner.invalid || center.invalid || outer.invalid) {
      setLocalDepthValidationError('Introdueix valors numèrics en mm ≥ 0 o deixa el camp buit per "No mesurat".');
      return;
    }
    setLocalDepthValidationError(null);
    await onSubmitManualTread({
      inner_mm: inner.value,
      center_mm: center.value,
      outer_mm: outer.value,
    });
  };

  const handleMarkNotMeasured = async () => {
    setLocalDepthValidationError(null);
    setDepthDraft({ inner: '', center: '', outer: '' });
    await onSubmitManualTread({ inner_mm: null, center_mm: null, outer_mm: null });
  };

  const renderOriginBadge = () => {
    if (simulated) {
      return (
        <Badge tone="warning" icon={<FlaskConical size={12} />}>
          Dades simulades
        </Badge>
      );
    }
    if (analysis?.origin === 'api') {
      return <Badge tone="info">API IA</Badge>;
    }
    if (analysis?.origin === 'manual') {
      return <Badge tone="dark">Validat API</Badge>;
    }
    if (analysis?.origin === 'demo') {
      return <Badge tone="yellow">Demo precargada</Badge>;
    }
    return null;
  };

  return (
    <section className={cx('card tire-card tire-capture-card', requiresReview && 'is-review', simulated && 'is-simulated')}>
      <div className="card-body">
        {/* Capçalera de posició + badges d'estat i origen */}
        <div className="row-between wrap" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="tire-pos">{TIRE_POSITION_SHORT[tire.position]}</span>
            <div>
              <div className="tire-title">{TIRE_POSITION_LABEL[tire.position]}</div>
              <div className="muted tire-brand">{formatTireBrandModel(tire)}</div>
            </div>
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {renderOriginBadge()}
            {requiresReview && (
              <Badge tone="danger" icon={<ShieldAlert size={12} />}>
                Requereix revisió
              </Badge>
            )}
            {status ? <TireStatusBadge status={status} /> : <Badge tone="outline">{NOT_MEASURED_LABEL}</Badge>}
          </div>
        </div>

        {/* Avís explícit de mode simulat a nivell de pneumàtic */}
        {simulated && (
          <div className="tire-alert is-simulated" role="status">
            <FlaskConical size={16} aria-hidden />
            <div>
              <strong>Mode simulat (backend no disponible)</strong>
              <p>
                {analysis?.fallbackReason ??
                  'Aquest pneumàtic conté dades simulades de demostració perquè el backend no ha respost.'}
              </p>
            </div>
          </div>
        )}

        {/* Alerta ben visible de requires_review i review_reasons */}
        {requiresReview && (
          <div className="tire-alert is-review" role="alert">
            <ShieldAlert size={16} aria-hidden />
            <div>
              <strong>Cal revisió de l&apos;operari (requires_review)</strong>
              {reviewReasons.length > 0 ? (
                <ul className="tire-alert-list">
                  {reviewReasons.map((reason, idx) => (
                    <li key={`${idx}-${reason}`}>{formatReviewReason(reason)}</li>
                  ))}
                </ul>
              ) : (
                <p>El backend ha marcat aquest pneumàtic per a verificació manual.</p>
              )}
            </div>
          </div>
        )}

        {/* BLOC 1: Foto del flanc i lectura via POST /tires/sidewall */}
        <div className="tire-subblock">
          <div className="row-between wrap" style={{ gap: 8 }}>
            <span className="tire-subblock-title">Flanc del pneumàtic</span>
            <div className="row wrap" style={{ gap: 6 }}>
              {tire.size && onCopySidewallToAll && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Copy />}
                  onClick={onCopySidewallToAll}
                  title="Copia les dades del flanc d'aquesta roda a les altres 3 posicions"
                >
                  Aplicar als 4
                </Button>
              )}
              <Button
                variant={tire.photoUrl ? 'secondary' : 'dark'}
                size="sm"
                loading={analyzingSidewall}
                icon={tire.photoUrl ? <RefreshCw /> : <Camera />}
                onClick={() => sidewallInputRef.current?.click()}
              >
                {analyzingSidewall
                  ? 'Analitzant flanc…'
                  : tire.photoUrl
                    ? 'Canviar foto'
                    : 'Pujar foto del flanc'}
              </Button>
              <input
                ref={sidewallInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onAnalyzeSidewall(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {sidewallError && (
            <div className="tire-alert is-error" role="alert">
              <AlertTriangle size={15} aria-hidden />
              <div>
                <strong>Error en analitzar el flanc</strong>
                <p>{sidewallError.message}</p>
                {sidewallError.warnings.length > 0 && (
                  <ul className="tire-alert-list">
                    {sidewallError.warnings.map((w, idx) => (
                      <li key={`${idx}-${w}`}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <div className="tire-sidewall-grid">
            <Photo
              src={tire.photoUrl}
              alt={`Flanc del pneumàtic ${TIRE_POSITION_LABEL[tire.position]}`}
              ratio="1"
              placeholder="Foto del flanc"
              tag={
                analyzingSidewall ? (
                  <Badge tone="dark">Analitzant…</Badge>
                ) : analysis?.confidence != null ? (
                  <Badge tone="dark">{formatPercent(analysis.confidence)}</Badge>
                ) : undefined
              }
            />
            <dl className="tire-specs tire-specs-detailed">
              <div>
                <dt>Mida</dt>
                <dd className={cx(tire.size ? 'mono' : 'muted')}>{formatSidewallValue(tire.size)}</dd>
              </div>
              <div>
                <dt>Marca</dt>
                <dd className={cx(!tire.brand && 'muted')}>{formatSidewallValue(tire.brand)}</dd>
              </div>
              <div>
                <dt>Model</dt>
                <dd className={cx(!tire.model && 'muted')}>{formatSidewallValue(tire.model)}</dd>
              </div>
              <div>
                <dt>DOT</dt>
                <dd className={cx(tire.dot ? 'mono' : 'muted')}>
                  {formatDotWithDate(tire.dot, analysis?.dotWeek, analysis?.dotYear)}
                </dd>
              </div>
              <div>
                <dt>Càrrega</dt>
                <dd className={cx(isMeasuredValue(tire.loadIndex) ? 'mono' : 'muted')}>
                  {formatLoadIndex(tire.loadIndex, analysis?.loadIndexDual, analysis?.loadKg)}
                </dd>
              </div>
              <div>
                <dt>Velocitat</dt>
                <dd className={cx(tire.speedCode ? 'mono' : 'muted')}>
                  {formatSpeedCode(tire.speedCode, analysis?.speedKmh)}
                </dd>
              </div>
              <div>
                <dt>Confiança</dt>
                <dd className={cx(isMeasuredValue(analysis?.confidence) ? 'mono' : 'muted')}>
                  {isMeasuredValue(analysis?.confidence) ? formatPercent(analysis.confidence) : NOT_READ_LABEL}
                </dd>
              </div>
              <div>
                <dt>Temps procés</dt>
                <dd className={cx(isMeasuredValue(analysis?.processingMs) ? 'mono' : 'muted')}>
                  {isMeasuredValue(analysis?.processingMs) ? `${Math.round(analysis.processingMs)} ms` : NOT_READ_LABEL}
                </dd>
              </div>
            </dl>
          </div>

          {analysis?.flags && analysis.flags.length > 0 && (
            <div className="row wrap" style={{ gap: 6 }}>
              <span className="muted" style={{ fontSize: 11 }}>
                Marcatges:
              </span>
              {analysis.flags.map((flag) => (
                <Badge key={flag} tone="outline">
                  {flag}
                </Badge>
              ))}
            </div>
          )}

          {analysis?.rawText && (
            <div className="tire-raw-ocr mono">
              <span>OCR:</span> {analysis.rawText}
            </div>
          )}

          {analysis?.warnings && analysis.warnings.length > 0 && (
            <div className="tire-alert is-warning" role="status">
              <AlertTriangle size={15} aria-hidden />
              <div>
                <strong>Avisos del flanc</strong>
                <ul className="tire-alert-list">
                  {analysis.warnings.map((w, idx) => (
                    <li key={`${idx}-${w}`}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Correcció manual de la mida amb /tires/sidewall/correct -> /tires/parse */}
          <div className="tire-manual-box">
            {tire.size !== null && (
              <div className="row-between">
                <span className="muted" style={{ fontSize: 12 }}>
                  {analysis?.endpointUsed === '/tires/sidewall/correct' || analysis?.endpointUsed === '/tires/parse'
                    ? `Última validació via ${analysis.endpointUsed}`
                    : 'Pots corregir la mida manualment si cal.'}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Edit3 />}
                  onClick={() => {
                    if (!manualOpen) setManualText(defaultManualText(tire));
                    setManualOpen((v) => !v);
                  }}
                >
                  {manualOpen ? 'Amagar correcció' : 'Corregir mida'}
                </Button>
              </div>
            )}

            {(manualOpen || tire.size === null) && (
              <form className="tire-manual-form" onSubmit={(e) => void handleManualSubmit(e)}>
                <label className="field">
                  <span className="field-label">
                    {tire.size === null
                      ? 'Mida no llegida — escriu-la manualment per validar-la'
                      : 'Correcció manual de la mida'}
                  </span>
                  <div className="tire-manual-row">
                    <Input
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder="Ex.: 205/55 R16 91V"
                      aria-label={`Mida manual ${TIRE_POSITION_LABEL[tire.position]}`}
                    />
                    <Button type="submit" variant="dark" size="sm" loading={correctingSidewall}>
                      Validar
                    </Button>
                  </div>
                </label>

                {manualFeedback?.error && (
                  <div className="tire-alert is-error" role="alert">
                    <AlertTriangle size={14} aria-hidden />
                    <div>
                      <strong>No s&apos;ha pogut validar la mida</strong>
                      <p>{manualFeedback.error}</p>
                    </div>
                  </div>
                )}

                {manualFeedback?.success && (
                  <div className="tire-inline-ok">
                    <CheckCircle2 size={14} aria-hidden />
                    <span>{manualFeedback.success}</span>
                  </div>
                )}

                {manualFeedback && manualFeedback.warnings.length > 0 && (
                  <div className="tire-alert is-warning" role="status">
                    <AlertTriangle size={14} aria-hidden />
                    <div>
                      <strong>Avisos del parser</strong>
                      <ul className="tire-alert-list">
                        {manualFeedback.warnings.map((w, idx) => (
                          <li key={`${idx}-${w}`}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>

        {/* BLOC 2: Profunditat del dibuix — Moneda d'1 € (Nivell 3) + Profundímetre manual */}
        <div className="tire-subblock">
          <div className="row-between wrap" style={{ gap: 8 }}>
            <span className="tire-subblock-title">Profunditat del dibuix</span>
            <div className="segmented tire-mode-switch" role="tablist" aria-label="Mètode de mesura del dibuix">
              <button
                type="button"
                role="tab"
                aria-selected={treadMode === 'coin'}
                onClick={() => setTreadMode('coin')}
              >
                <Coins size={13} aria-hidden />
                Moneda d&apos;1 €
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={treadMode === 'manual'}
                onClick={() => setTreadMode('manual')}
              >
                <Ruler size={13} aria-hidden />
                Profundímetre
              </button>
            </div>
          </div>

          {treadMode === 'coin' ? (
            <CoinTreadPanel
              depth={tire.depth}
              zoneFiles={coinZoneFiles}
              zonePreviews={coinZonePreviews}
              measuringZone={measuringCoinZone}
              zoneErrors={coinZoneErrors}
              onMeasureCoin={onMeasureCoin}
            />
          ) : (
            <form className="stack" style={{ gap: 10 }} onSubmit={(e) => void handleManualTreadSubmit(e)}>
              <div className="tire-inputs">
                {TREAD_ZONES.map((zone) => (
                  <label key={zone} className="field">
                    <span className="field-label">{TREAD_ZONE_LABEL[zone]}</span>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step={0.1}
                      min={0}
                      max={20}
                      suffix="mm"
                      value={depthDraft[zone]}
                      placeholder={NOT_MEASURED_LABEL}
                      onChange={(e) => {
                        setLocalDepthValidationError(null);
                        setDepthDraft((prev) => ({ ...prev, [zone]: e.target.value }));
                      }}
                    />
                  </label>
                ))}
              </div>

              {(localDepthValidationError || treadError) && (
                <div className="tire-alert is-error" role="alert">
                  <AlertTriangle size={14} aria-hidden />
                  <div>
                    <strong>Error en registrar les profunditats</strong>
                    <p>{localDepthValidationError ?? treadError}</p>
                  </div>
                </div>
              )}

              <div className="row-between wrap" style={{ gap: 8 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <Button type="submit" variant="secondary" size="sm" loading={savingTread} icon={<Gauge />}>
                    {savingTread ? 'Registrant…' : 'Registrar profunditats'}
                  </Button>
                  {hasAnyDepth(tire.depth) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={savingTread}
                      onClick={() => void handleMarkNotMeasured()}
                    >
                      Marcar no mesurat
                    </Button>
                  )}
                </div>
                {depthDraftDirty && (
                  <span className="muted" style={{ fontSize: 11 }}>
                    Canvis pendents de registrar
                  </span>
                )}
              </div>

              <TreadDepthBars depth={tire.depth} />
            </form>
          )}

          {/* Resum del TreadDepthResult actual */}
          <div className="tread-result-summary">
            <div className="row-between wrap" style={{ gap: 6 }}>
              <span className="muted" style={{ fontSize: 12 }}>
                Mètode: <strong style={{ color: 'var(--black)' }}>{formatTreadMethod(tire.depth.method)}</strong>
              </span>
              {tire.depth.source === 'simulated' && (
                <Badge tone="warning" icon={<FlaskConical size={11} />}>
                  Profunditat simulada
                </Badge>
              )}
            </div>
            <div className="tread-values-inline">
              {TREAD_ZONES.map((z) => {
                const mm = tire.depth[z];
                const measured = isMeasuredValue(mm);
                return (
                  <span key={z} className="tread-pill">
                    <span className="muted">{TREAD_ZONE_LABEL[z]}:</span>{' '}
                    <strong className={cx(measured ? 'mono' : 'muted')}>
                      {measured ? `${mm.toFixed(1).replace('.', ',')} mm` : NOT_MEASURED_LABEL}
                    </strong>
                  </span>
                );
              })}
            </div>
            {tire.depth.intervalEstimate && (
              <div className="muted" style={{ fontSize: 12 }}>
                Interval estimat: <span className="mono">{tire.depth.intervalEstimate}</span>
              </div>
            )}
            {tire.depth.notes && (
              <div className="muted" style={{ fontSize: 12 }}>
                Notes: {tire.depth.notes}
              </div>
            )}
          </div>

          {irregular && (
            <div className="tire-warning">
              <AlertTriangle size={14} aria-hidden />
              Desgaste irregular entre hombros: revisar alineación y presión.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
