import { AlertTriangle, CheckCircle2, Coins, Server, ShieldAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  analyzeTireSidewall,
  correctTireSidewall,
  getTiresApiBaseUrl,
  measureTreadWithCoin,
  submitManualTread,
  TiresApiError,
  type ManualTreadInput,
} from '@/api/tires';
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

  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const previewUrlsRef = useRef<string[]>([]);

  const createPreviewUrl = (file: File): string => {
    const url = URL.createObjectURL(file);
    previewUrlsRef.current.push(url);
    return url;
  };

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
    // Mostra immediatament la vista prèvia local mentre s'analitza.
    updateTire(position, (current) => ({ ...current, photoUrl }));
    setSidewallErrors((prev) => ({ ...prev, [position]: null }));
    setAnalyzingPos((prev) => ({ ...prev, [position]: true }));

    try {
      const result = await analyzeTireSidewall(file, makeTireId(position));
      setApiConnected(true);
      updateTire(position, (current) =>
        applyTireAnalysisToTire(current, result, 'api', { photoUrl }),
      );
      toast.show({
        title: result.requires_review
          ? `${TIRE_POSITION_LABEL[position]}: cal revisió`
          : `${TIRE_POSITION_LABEL[position]} analitzat`,
        description: result.sidewall.size_text
          ? `Mida: ${result.sidewall.size_text}`
          : 'Mida no llegida: pots introduir-la manualment.',
        tone: result.requires_review ? 'warning' : 'success',
      });
    } catch (err) {
      const apiErr = err instanceof TiresApiError ? err : null;
      if (apiErr?.isUnavailable) setApiConnected(false);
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
      updateTire(position, (current) =>
        applySidewallParseToTire(current, res.sidewall, 'manual', {
          analysis: res.analysis,
          endpointUsed: res.endpointUsed,
        }),
      );
      const parsedSize = res.sidewall.size_text ?? (
        res.sidewall.width_mm !== null && res.sidewall.aspect_ratio !== null && res.sidewall.rim_inches !== null
          ? `${res.sidewall.width_mm}/${res.sidewall.aspect_ratio} ${res.sidewall.construction ?? 'R'}${res.sidewall.rim_inches}`
          : null
      );
      if (!parsedSize) {
        return {
          ok: false,
          error: "El parser no ha pogut reconèixer una mida vàlida en el text introduït.",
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
      const apiErr = err instanceof TiresApiError ? err : null;
      if (apiErr?.isUnavailable) setApiConnected(false);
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
      const apiErr = err instanceof TiresApiError ? err : null;
      if (apiErr?.isUnavailable) setApiConnected(false);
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
    const existingUrl = list.find((t) => t.position === position)?.depth.coinZones?.[zone]?.photoUrl;
    const photoUrl = isSameFile && existingUrl ? existingUrl : createPreviewUrl(file);

    setCoinFiles((prev) => ({
      ...prev,
      [position]: { ...(prev[position] ?? {}), [zone]: file },
    }));
    setCoinErrors((prev) => ({
      ...prev,
      [position]: { ...(prev[position] ?? {}), [zone]: undefined },
    }));
    setMeasuringCoinPos((prev) => ({ ...prev, [position]: zone }));

    // Assegura que la foto apareix immediatament mentre es calcula.
    if (!isSameFile) {
      updateTire(position, (current) => ({
        ...current,
        depth: {
          ...current.depth,
          coinZones: {
            ...(current.depth.coinZones ?? {}),
            [zone]: {
              zone,
              depthMm: current.depth.coinZones?.[zone]?.depthMm ?? null,
              confidence: null,
              coin: null,
              treadLineY: null,
              lineSource: null,
              mmPerPx: null,
              warnings: [],
              photoUrl,
              source: 'api',
            },
          },
        },
      }));
    }

    try {
      const result = await measureTreadWithCoin(file, zone, treadLineY);
      setApiConnected(true);
      updateTire(position, (current) => applyCoinMeasurementToTire(current, result, 'api', photoUrl));
      toast.show({
        title: `${TIRE_POSITION_LABEL[position]} · ${TREAD_ZONE_LABEL[zone]}`,
        description: isMeasuredValue(result.depth_mm)
          ? `Profunditat: ${result.depth_mm.toFixed(1).replace('.', ',')} mm`
          : 'No mesurat — toca sobre la foto per marcar la línia de la goma.',
        tone: isMeasuredValue(result.depth_mm) ? 'success' : 'warning',
      });
    } catch (err) {
      const apiErr = err instanceof TiresApiError ? err : null;
      if (apiErr?.isUnavailable) setApiConnected(false);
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

  const byPos = (p: TirePosition) => list.find((t) => t.position === p)!;

  return (
    <div className="stack" style={{ gap: 20 }}>
      {/* Barra resum del pas de pneumàtics + estat de l'API */}
      <div className="tires-step-bar">
        <div className="row wrap" style={{ gap: 10 }}>
          <Badge tone={apiConnected === false ? 'danger' : apiConnected ? 'success' : 'info'} icon={<Server size={12} />}>
            API pneumàtics: {getTiresApiBaseUrl()}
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
        </div>
      </div>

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
