import { AlertTriangle, CheckCircle2, Coins, FlaskConical, Server, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import {
  analyzeTireSidewall,
  composeSidewallSize,
  correctTireSidewall,
  getTiresApiBaseUrl,
  isBackendUnavailableError,
  measureTreadWithCoin,
  submitManualTread,
  TiresApiError,
  type ManualTreadInput,
} from '@/api/tires';
import {
  buildSimulatedCoinMeasurement,
  buildSimulatedManualTread,
  buildSimulatedSidewallAnalysis,
  buildSimulatedSidewallParse,
} from '@/api/tiresFallback';
import { TireCaptureCard, type SidewallFeedback } from '@/components/domain/TireCaptureCard';
import { Badge, Notice, useToast } from '@/components/ui';
import { TIRE_POSITION_LABEL, TIRE_POSITIONS } from '@/data/labels';
import type { Tire, TirePosition, TreadZoneKey } from '@/data/types';
import {
  applyCoinMeasurementToTire,
  applySidewallParseToTire,
  applyTireAnalysisToTire,
  hasAllDepths,
  isMeasuredValue,
  isTireRealApi,
  isTireSimulated,
  LEGAL_MIN_DEPTH_MM,
  TREAD_ZONE_LABEL,
  treadResultToTireDepth,
} from '@/lib/tires';

export function emptyTires(): Tire[] {
  return TIRE_POSITIONS.map((position) => ({
    position,
    brand: null,
    model: null,
    size: null,
    loadIndex: null,
    speedCode: null,
    dot: null,
    depth: {
      inner: null,
      center: null,
      outer: null,
      method: 'not_measured',
      intervalEstimate: null,
      notes: null,
    },
  }));
}

export function tiresMeasured(tires: Tire[]): boolean {
  return tires.length === 4 && tires.every((t) => Boolean(t.size) && hasAllDepths(t.depth));
}

export interface StepTiresProps {
  tires: Tire[];
  inspectionCode?: string;
  onChange: (updater: (prev: Tire[]) => Tire[]) => void;
}

export function StepTires({ tires, inspectionCode, onChange }: StepTiresProps) {
  const toast = useToast();
  const list = tires.length === 4 ? tires : emptyTires();

  const [analyzingPos, setAnalyzingPos] = useState<Partial<Record<TirePosition, boolean>>>({});
  const [correctingPos, setCorrectingPos] = useState<Partial<Record<TirePosition, boolean>>>({});
  const [savingTreadPos, setSavingTreadPos] = useState<Partial<Record<TirePosition, boolean>>>({});
  const [measuringCoinPos, setMeasuringCoinPos] = useState<Partial<Record<TirePosition, TreadZoneKey | null>>>({});

  const [sidewallErrors, setSidewallErrors] = useState<Partial<Record<TirePosition, SidewallFeedback | null>>>({});
  const [treadErrors, setTreadErrors] = useState<Partial<Record<TirePosition, string | null>>>({});
  const [coinErrors, setCoinErrors] = useState<Partial<Record<TirePosition, Partial<Record<TreadZoneKey, string>>>>>({});
  const [coinFiles, setCoinFiles] = useState<Partial<Record<TirePosition, Partial<Record<TreadZoneKey, File>>>>>({});
  const [coinPreviews, setCoinPreviews] = useState<Partial<Record<TirePosition, Partial<Record<TreadZoneKey, string>>>>>({});

  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  const createPreviewUrl = (file: File): string => URL.createObjectURL(file);

  const updateTire = (position: TirePosition, mapper: (current: Tire) => Tire) => {
    onChange((prev) => {
      const base = prev.length === 4 ? prev : emptyTires();
      return base.map((t) => (t.position === position ? mapper(t) : t));
    });
  };

  const makeTireId = (position: TirePosition) =>
    inspectionCode ? `${inspectionCode}-${position}` : position;

  const handleAnalyzeSidewall = async (position: TirePosition, file: File) => {
    const photoUrl = createPreviewUrl(file);
    updateTire(position, (current) => ({ ...current, photoUrl }));
    setSidewallErrors((prev) => ({ ...prev, [position]: null }));
    setAnalyzingPos((prev) => ({ ...prev, [position]: true }));

    try {
      const result = await analyzeTireSidewall(file, makeTireId(position));
      setApiConnected(true);
      setUnavailableReason(null);
      updateTire(position, (current) =>
        applyTireAnalysisToTire(current, result, 'api', { photoUrl }),
      );
      const sizeText = composeSidewallSize(result.sidewall);
      toast.show({
        title: result.requires_review
          ? `${TIRE_POSITION_LABEL[position]}: cal revisió`
          : `${TIRE_POSITION_LABEL[position]} analitzat`,
        description: sizeText
          ? `Mida: ${sizeText}`
          : 'Mida no llegida: pots introduir-la manualment.',
        tone: result.requires_review ? 'warning' : 'success',
      });
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setApiConnected(false);
        setUnavailableReason(err.message);
        const simulated = buildSimulatedSidewallAnalysis(position, makeTireId(position));
        updateTire(position, (current) =>
          applyTireAnalysisToTire(current, simulated, 'simulated', {
            photoUrl,
            fallbackReason: `${err.message} S'han carregat dades simulades de demostració.`,
          }),
        );
        toast.show({
          title: 'Mode simulat (backend no disponible)',
          description: `${TIRE_POSITION_LABEL[position]}: s'han aplicat dades simulades clarament etiquetades.`,
          tone: 'warning',
        });
        return;
      }

      const apiErr = err instanceof TiresApiError ? err : null;
      const message = apiErr?.message ?? 'Error inesperat en analitzar la foto del flanc.';
      const warnings = apiErr?.warnings ?? [];
      setSidewallErrors((prev) => ({ ...prev, [position]: { message, warnings } }));
      toast.show({
        title: `Error flanc (${TIRE_POSITION_LABEL[position]})`,
        description: message,
        tone: 'danger',
      });
    } finally {
      setAnalyzingPos((prev) => ({ ...prev, [position]: false }));
    }
  };

  const handleCorrectSidewall = async (
    position: TirePosition,
    text: string,
  ): Promise<{ ok: boolean; error?: string; warnings: string[] }> => {
    setCorrectingPos((prev) => ({ ...prev, [position]: true }));
    try {
      const res = await correctTireSidewall({ text, tire_id: makeTireId(position) });
      setApiConnected(true);
      setUnavailableReason(null);
      updateTire(position, (current) =>
        applySidewallParseToTire(current, res.sidewall, 'manual', {
          analysis: res.analysis,
          endpointUsed: res.endpointUsed,
        }),
      );
      const parsedSize = composeSidewallSize(res.sidewall);
      if (!parsedSize) {
        return {
          ok: false,
          error: 'El parser no ha pogut reconèixer una mida vàlida en el text introduït.',
          warnings: res.sidewall.warnings,
        };
      }
      toast.show({
        title: `Mida actualitzada (${TIRE_POSITION_LABEL[position]})`,
        description: parsedSize,
        tone: res.sidewall.warnings.length ? 'warning' : 'success',
      });
      return { ok: true, warnings: res.sidewall.warnings };
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setApiConnected(false);
        setUnavailableReason(err.message);
        const simulatedParse = buildSimulatedSidewallParse(text);
        const parsedSize = composeSidewallSize(simulatedParse);
        updateTire(position, (current) =>
          applySidewallParseToTire(current, simulatedParse, 'simulated', {
            endpointUsed: 'simulated',
            fallbackReason: `${err.message} Validació realitzada en mode simulat.`,
          }),
        );
        if (!parsedSize) {
          return {
            ok: false,
            error: 'Mode simulat (backend no disponible): no s’ha reconegut una mida vàlida (ex.: 205/55 R16 91V).',
            warnings: simulatedParse.warnings,
          };
        }
        toast.show({
          title: 'Mode simulat (backend no disponible)',
          description: `Mida ${parsedSize} validada localment en mode simulat.`,
          tone: 'warning',
        });
        return { ok: true, warnings: simulatedParse.warnings };
      }

      const apiErr = err instanceof TiresApiError ? err : null;
      return {
        ok: false,
        error: apiErr?.message ?? 'No s’ha pogut validar la mida amb el servidor.',
        warnings: apiErr?.warnings ?? [],
      };
    } finally {
      setCorrectingPos((prev) => ({ ...prev, [position]: false }));
    }
  };

  const handleSubmitManualTread = async (
    position: TirePosition,
    input: ManualTreadInput,
  ): Promise<{ ok: boolean; error?: string }> => {
    setSavingTreadPos((prev) => ({ ...prev, [position]: true }));
    setTreadErrors((prev) => ({ ...prev, [position]: null }));

    try {
      const result = await submitManualTread(input);
      setApiConnected(true);
      setUnavailableReason(null);
      updateTire(position, (current) => ({
        ...current,
        depth: {
          ...treadResultToTireDepth(result, 'api'),
          coinZones: current.depth.coinZones,
        },
      }));
      toast.show({
        title: `Profunditat registrada (${TIRE_POSITION_LABEL[position]})`,
        description: result.method === 'not_measured' ? 'Marcat com a No mesurat.' : 'Profundímetre manual guardat.',
        tone: 'success',
      });
      return { ok: true };
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setApiConnected(false);
        setUnavailableReason(err.message);
        const simulated = buildSimulatedManualTread(input);
        updateTire(position, (current) => ({
          ...current,
          depth: {
            ...treadResultToTireDepth(simulated, 'simulated'),
            coinZones: current.depth.coinZones,
          },
        }));
        toast.show({
          title: 'Mode simulat (backend no disponible)',
          description: `Profunditats de ${TIRE_POSITION_LABEL[position]} guardades en mode simulat.`,
          tone: 'warning',
        });
        return { ok: true };
      }

      const apiErr = err instanceof TiresApiError ? err : null;
      const message = apiErr?.message ?? 'No s’han pogut registrar les profunditats.';
      setTreadErrors((prev) => ({ ...prev, [position]: message }));
      return { ok: false, error: message };
    } finally {
      setSavingTreadPos((prev) => ({ ...prev, [position]: false }));
    }
  };

  const handleMeasureCoin = async (
    position: TirePosition,
    zone: TreadZoneKey,
    file: File,
    treadLineY?: number,
  ) => {
    const existingFile = coinFiles[position]?.[zone];
    const isSameFile = existingFile === file;
    const existingUrl =
      coinPreviews[position]?.[zone] ??
      list.find((t) => t.position === position)?.depth.coinZones?.[zone]?.photoUrl;
    const photoUrl = isSameFile && existingUrl ? existingUrl : createPreviewUrl(file);

    setCoinFiles((prev) => ({
      ...prev,
      [position]: { ...(prev[position] ?? {}), [zone]: file },
    }));
    setCoinPreviews((prev) => ({
      ...prev,
      [position]: { ...(prev[position] ?? {}), [zone]: photoUrl },
    }));
    setCoinErrors((prev) => ({
      ...prev,
      [position]: { ...(prev[position] ?? {}), [zone]: undefined },
    }));
    setMeasuringCoinPos((prev) => ({ ...prev, [position]: zone }));

    try {
      const result = await measureTreadWithCoin(file, zone, treadLineY);
      setApiConnected(true);
      setUnavailableReason(null);
      updateTire(position, (current) => applyCoinMeasurementToTire(current, result, 'api', photoUrl));
      toast.show({
        title: `${TIRE_POSITION_LABEL[position]} · ${TREAD_ZONE_LABEL[zone]}`,
        description: isMeasuredValue(result.depth_mm)
          ? `Profunditat: ${result.depth_mm.toFixed(1).replace('.', ',')} mm`
          : 'No mesurat — toca sobre la foto per marcar la línia de la goma.',
        tone: isMeasuredValue(result.depth_mm) ? 'success' : 'warning',
      });
    } catch (err) {
      if (isBackendUnavailableError(err)) {
        setApiConnected(false);
        setUnavailableReason(err.message);
        const simulated = await buildSimulatedCoinMeasurement(position, zone, file, treadLineY);
        updateTire(position, (current) => applyCoinMeasurementToTire(current, simulated, 'simulated', photoUrl));
        toast.show({
          title: 'Mode simulat (backend no disponible)',
          description: `${TIRE_POSITION_LABEL[position]} · ${TREAD_ZONE_LABEL[zone]}: ${
            isMeasuredValue(simulated.depth_mm)
              ? `${simulated.depth_mm.toFixed(1).replace('.', ',')} mm (simulat)`
              : 'No mesurat (simulat)'
          }`,
          tone: 'warning',
        });
        return;
      }

      const apiErr = err instanceof TiresApiError ? err : null;
      const message = apiErr?.message ?? 'Error en calcular la profunditat amb la moneda d’1 €.';
      setCoinErrors((prev) => ({
        ...prev,
        [position]: { ...(prev[position] ?? {}), [zone]: message },
      }));
      toast.show({
        title: `Error moneda 1 € (${TIRE_POSITION_LABEL[position]})`,
        description: message,
        tone: 'danger',
      });
    } finally {
      setMeasuringCoinPos((prev) => ({ ...prev, [position]: null }));
    }
  };

  const copySidewallToAll = (sourceTire: Tire) => {
    onChange((prev) => {
      const base = prev.length === 4 ? prev : emptyTires();
      return base.map((t) => {
        if (t.position === sourceTire.position) return t;
        return {
          ...t,
          brand: sourceTire.brand,
          model: sourceTire.model ?? null,
          size: sourceTire.size,
          loadIndex: sourceTire.loadIndex,
          speedCode: sourceTire.speedCode,
          dot: sourceTire.dot ?? t.dot ?? null,
          analysis: sourceTire.analysis
            ? {
                ...sourceTire.analysis,
                tireId: makeTireId(t.position),
              }
            : t.analysis,
        };
      });
    });
    toast.show({
      title: 'Flanc aplicat als 4 pneumàtics',
      description: sourceTire.size ?? undefined,
      tone: 'success',
    });
  };

  const withSizeCount = list.filter((t) => Boolean(t.size)).length;
  const withDepthCount = list.filter((t) => hasAllDepths(t.depth)).length;
  const reviewCount = list.filter((t) => t.analysis?.requiresReview).length;
  const simulatedCount = list.filter((t) => isTireSimulated(t)).length;
  const realApiCount = list.filter((t) => isTireRealApi(t) && !isTireSimulated(t)).length;
  const showSimulatedBanner = apiConnected === false || simulatedCount > 0;
  const hasMixedRealAndSimulated = simulatedCount > 0 && realApiCount > 0;

  const byPos = (p: TirePosition) => list.find((t) => t.position === p)!;

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Barra resum del pas de pneumàtics + estat de l'API */}
      <div className="tires-step-bar">
        <div className="row wrap" style={{ gap: 10 }}>
          <Badge
            tone={showSimulatedBanner ? 'warning' : apiConnected ? 'success' : 'info'}
            icon={showSimulatedBanner ? <FlaskConical size={12} /> : <Server size={12} />}
          >
            {showSimulatedBanner
              ? 'Mode simulat (backend no disponible)'
              : `API pneumàtics: ${getTiresApiBaseUrl()}`}
          </Badge>
          <Badge tone={withSizeCount === 4 ? 'success' : 'neutral'} icon={<CheckCircle2 size={12} />}>
            Flancs llegits: {withSizeCount}/4
          </Badge>
          <Badge tone={withDepthCount === 4 ? 'success' : 'neutral'} icon={<Coins size={12} />}>
            Profunditats completes: {withDepthCount}/4
          </Badge>
          {reviewCount > 0 && (
            <Badge tone="danger" icon={<ShieldAlert size={12} />}>
              {reviewCount} requereix(en) revisió
            </Badge>
          )}
          {simulatedCount > 0 && (
            <Badge tone="warning" icon={<FlaskConical size={12} />}>
              {simulatedCount} amb dades simulades
            </Badge>
          )}
        </div>
      </div>

      {/* Banner ben visible quan el backend no respon i s'activa el fallback simulat */}
      {showSimulatedBanner && (
        <Notice tone="yellow" icon={FlaskConical}>
          <strong>Mode simulat (backend no disponible).</strong>{' '}
          No s&apos;ha pogut connectar amb el servei d&apos;IA de pneumàtics ({getTiresApiBaseUrl()}).{' '}
          {unavailableReason ? `${unavailableReason} ` : ''}
          Les lectures d&apos;aquesta sessió que no han arribat del backend funcionen amb{' '}
          <strong>dades simulades</strong> clarament etiquetades (també pots provar el toc sobre la foto de la moneda
          d&apos;1 € per ajustar la línia de la goma).
          {hasMixedRealAndSimulated && (
            <>
              {' '}
              <strong>Atenció:</strong> aquest vehicle combina {realApiCount} pneumàtic(s) amb dades reals de l&apos;API
              i {simulatedCount} amb dades simulades; cada targeta indica el seu origen.
            </>
          )}
        </Notice>
      )}

      <Notice tone="neutral" icon={AlertTriangle}>
        Puja una foto del flanc de cada roda per llegir mida, marca, DOT i índexs automàticament. Per al dibuix,
        pots mesurar amb <strong>moneda d&apos;1 €</strong> (3 zones) o amb <strong>profundímetre manual</strong>.
        El mínim legal és <strong>{LEGAL_MIN_DEPTH_MM.toString().replace('.', ',')} mm</strong>.
      </Notice>

      <div className="tire-axle-layout">
        <div className="axle-label">Eje delantero</div>
        <div className="tire-grid">
          {TIRE_POSITIONS.slice(0, 2).map((pos) => {
            const tire = byPos(pos);
            return (
              <TireCaptureCard
                key={pos}
                tire={tire}
                analyzingSidewall={Boolean(analyzingPos[pos])}
                correctingSidewall={Boolean(correctingPos[pos])}
                savingTread={Boolean(savingTreadPos[pos])}
                measuringCoinZone={measuringCoinPos[pos] ?? null}
                sidewallError={sidewallErrors[pos] ?? null}
                treadError={treadErrors[pos] ?? null}
                coinZoneErrors={coinErrors[pos] ?? {}}
                coinZoneFiles={coinFiles[pos] ?? {}}
                coinZonePreviews={coinPreviews[pos] ?? {}}
                onAnalyzeSidewall={(file) => handleAnalyzeSidewall(pos, file)}
                onCorrectSidewall={(text) => handleCorrectSidewall(pos, text)}
                onSubmitManualTread={(input) => handleSubmitManualTread(pos, input)}
                onMeasureCoin={(zone, file, lineY) => handleMeasureCoin(pos, zone, file, lineY)}
                onCopySidewallToAll={() => copySidewallToAll(tire)}
              />
            );
          })}
        </div>

        <div className="axle-label">Eje trasero</div>
        <div className="tire-grid">
          {TIRE_POSITIONS.slice(2).map((pos) => {
            const tire = byPos(pos);
            return (
              <TireCaptureCard
                key={pos}
                tire={tire}
                analyzingSidewall={Boolean(analyzingPos[pos])}
                correctingSidewall={Boolean(correctingPos[pos])}
                savingTread={Boolean(savingTreadPos[pos])}
                measuringCoinZone={measuringCoinPos[pos] ?? null}
                sidewallError={sidewallErrors[pos] ?? null}
                treadError={treadErrors[pos] ?? null}
                coinZoneErrors={coinErrors[pos] ?? {}}
                coinZoneFiles={coinFiles[pos] ?? {}}
                coinZonePreviews={coinPreviews[pos] ?? {}}
                onAnalyzeSidewall={(file) => handleAnalyzeSidewall(pos, file)}
                onCorrectSidewall={(text) => handleCorrectSidewall(pos, text)}
                onSubmitManualTread={(input) => handleSubmitManualTread(pos, input)}
                onMeasureCoin={(zone, file, lineY) => handleMeasureCoin(pos, zone, file, lineY)}
                onCopySidewallToAll={() => copySidewallToAll(tire)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
