import type { TireAnalysis, TirePosition, TreadMethod } from '@/data/types';
import { ChalkCircle, ChalkLegalMark, ChalkTitle, ChalkWave } from '@/components/chalk/Chalk';
import { cx } from '@/lib/format';
import {
  HEALTH_LABEL,
  LEGAL_MIN_MM,
  NEW_TREAD_MM,
  POSITIONS,
  POSITION_LABEL,
  ZONES,
  depthHealth,
  formatDepth,
  intervalText,
  lifeRatio,
  tireHealth,
} from '@/lib/tires';

const METHOD: Record<TreadMethod, string> = {
  not_measured: 'Sense mesurar',
  manual_gauge: 'Galga manual',
  interval_classifier: 'Classificador de la IA',
  calibrated_geometry: 'Geometria calibrada',
  coin_reference: 'Moneda d’1 €',
  groove_reference: 'Solcs amb l’arc (experimental)',
};

/** Avisos del backend (en inglés) traducidos; si llega uno nuevo se muestra tal cual. */
const REASON: Record<string, string> = {
  'inner zone below legal minimum': 'Zona interior per sota del mínim legal',
  'sidewall not read': 'Flanc sense llegir',
  'tread depth not measured': 'Profunditat sense mesurar',
};

const dotText = (t: TireAnalysis) => {
  const d = t.sidewall?.dot;
  if (!d) return null;
  return d.week && d.year ? `${String(d.week).padStart(2, '0')}/${d.year}` : d.raw;
};

/** Tarjeta amarilla y negra con las 4 ruedas: vida útil, dibujo por zonas y lectura del flanco. */
export function TireStatusCard({
  tires,
  open,
  onToggle,
}: {
  tires: Record<TirePosition, TireAnalysis>;
  open: TirePosition | null;
  onToggle: (p: TirePosition) => void;
}) {
  const toChange = POSITIONS.filter((p) => ['warn', 'critical'].includes(tireHealth(tires[p].tread_depth))).length;
  const unmeasured = POSITIONS.filter((p) => tireHealth(tires[p].tread_depth) === 'none').length;
  const summary =
    unmeasured === 4
      ? 'Encara no s’ha mesurat cap roda'
      : [toChange ? `${toChange} per canviar` : 'Totes en bon estat', unmeasured ? `${unmeasured} sense mesurar` : null]
          .filter(Boolean)
          .join(' · ');
  const sel = open ? tires[open] : null;

  return (
    <section className="tire-card" aria-labelledby="tires-title">
      <img className="tire-breakout" src="/rodi-assets/neumatico.png" alt="" width={432} height={541} aria-hidden />
      <div className="tire-card-head">
        <h2 id="tires-title">
          <ChalkTitle>Estat dels pneumàtics</ChalkTitle>
        </h2>
        <p className="tire-card-sub">{summary}</p>
        <p className="tire-legend" aria-label="Semàfor de profunditat del dibuix">
          <span>
            <i className="is-ok" />≥ 4 mm
          </span>
          <span>
            <i className="is-plan" />3–4 mm
          </span>
          <span>
            <i className="is-warn" />1,6–3 mm
          </span>
          <span>
            <i className="is-critical" />&lt; 1,6 mm il·legal
          </span>
        </p>
      </div>

      <div className="tire-grid">
        {POSITIONS.map((p) => {
          const t = tires[p];
          const health = tireHealth(t.tread_depth);
          const life = lifeRatio(t.tread_depth);
          const sw = t.sidewall;
          const isOpen = open === p;
          return (
            <button
              key={p}
              type="button"
              className={cx('tire-tile', `is-${health}`, isOpen && 'is-open')}
              aria-expanded={isOpen}
              aria-controls="tire-detail"
              onClick={() => onToggle(p)}
            >
              <span className="tile-top">
                <span className="tile-pos">{POSITION_LABEL[p]}</span>
                <span className={cx('badge', `is-${health}`)}>{HEALTH_LABEL[health]}</span>
              </span>
              <span className="tile-life">
                <span className="tile-life-value num">
                  {life == null ? (intervalText(t.tread_depth) ?? '—') : Math.round(life * 100)}
                  {/* Cambio urgente: el mecánico lo rodea con tiza */}
                  {health === 'critical' && <ChalkCircle />}
                  {/* Cambio preventivo: subrayado ondulado, «vigilar» */}
                  {health === 'warn' && <ChalkWave />}
                </span>
                <span className="tile-life-unit" title="Dibuix que queda fins al mínim legal a Espanya (1,6 mm) a la zona més gastada. El 100 % correspon a un pneumàtic nou de 8 mm.">
                  {life == null
                    ? intervalText(t.tread_depth)
                      ? 'mm · estimació de la IA'
                      : 'sense mesurar'
                    : '% fins al límit legal'}
                </span>
              </span>
              <span className="tele" aria-label="Profunditat del dibuix per zona">
                {ZONES.map(([key, , short]) => {
                  const v = t.tread_depth[key];
                  return (
                    <span key={key} className={cx('tele-col', `is-${depthHealth(v)}`)}>
                      <span className="tele-value num">{v == null ? '—' : formatDepth(v)}</span>
                      <span className="tele-trackwrap" aria-hidden>
                        <span className="tele-track">
                          <span style={{ height: `${Math.min(1, (v ?? 0) / NEW_TREAD_MM) * 100}%` }} />
                        </span>
                        {/* Mínimo legal (1,6 mm) marcado a tiza a lo ancho de la barra */}
                        <span className="tele-legal" style={{ bottom: `${(LEGAL_MIN_MM / NEW_TREAD_MM) * 100}%` }}>
                          <ChalkLegalMark />
                        </span>
                      </span>
                      <span className="tele-label">{short}</span>
                    </span>
                  );
                })}
              </span>
              <span className="tile-ocr">
                <span className="tile-ocr-size num">{sw?.size_text ?? 'Flanc sense llegir'}</span>
                {sw?.brand && <span className="tile-ocr-brand">{sw.brand}</span>}
              </span>
            </button>
          );
        })}
      </div>

      {open && sel && (
        <div className="tire-detail" id="tire-detail" aria-live="polite">
          <h3>{POSITION_LABEL[open]} · lectura completa</h3>
          <dl className="tire-facts">
            <div>
              <dt>Mida</dt>
              <dd className="num">{sel.sidewall?.size_text ?? 'Sense llegir'}</dd>
            </div>
            <div>
              <dt>Marca i model</dt>
              <dd>{[sel.sidewall?.brand, sel.sidewall?.model].filter(Boolean).join(' ') || '—'}</dd>
            </div>
            <div>
              <dt>DOT</dt>
              <dd className="num">{dotText(sel) ?? '—'}</dd>
            </div>
            <div>
              <dt>Lectura del flanc</dt>
              <dd className="num">
                {sel.sidewall
                  ? sel.sidewall.source === 'manual'
                    ? 'Manual'
                    : `OCR${sel.sidewall.confidence != null ? ` · ${Math.round(sel.sidewall.confidence * 100)} %` : ''}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Profunditat</dt>
              <dd className="num">
                {ZONES.map(([key, , short]) => {
                  const v = sel.tread_depth[key];
                  return `${short} ${v == null ? '—' : formatDepth(v)}`;
                }).join(' · ')}{' '}
                mm
              </dd>
            </div>
            <div>
              <dt>Mètode</dt>
              <dd>{METHOD[sel.tread_depth.method]}</dd>
            </div>
          </dl>
          {sel.review_reasons.length > 0 && (
            <ul className="tire-reasons">
              {sel.review_reasons.map((r) => (
                <li key={r}>{REASON[r] ?? r}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
