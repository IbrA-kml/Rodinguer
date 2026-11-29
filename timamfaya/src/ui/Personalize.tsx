import { Car, Loader2, Sparkles } from 'lucide-react';
import { BODY_PRESETS } from '@/personalize/body';
import type { BodyType } from '@/viewer/contract';
import type { CarTemplate } from '@/viewer/templates';
import { SWATCHES, type Detected, type PaintChoice } from './usePersonalize';

interface Props {
  body: BodyType;
  paint: PaintChoice;
  detected: Detected | null;
  detecting: boolean;
  /** False with the sample: there are no photos to detect from. */
  canDetect: boolean;
  onBody: (b: BodyType) => void;
  onPaint: (p: PaintChoice) => void;
  /** Template library + the template currently shown. */
  templates: CarTemplate[];
  template: CarTemplate;
  onTemplate: (id: string) => void;
}

const BODY_ORDER: BodyType[] = ['sedan', 'familiar', 'compacte', 'suv'];

/** "El teu cotxe": body variant + paint (auto-detected from the evidence crops or manual). */
export function Personalize({ body, paint, detected, detecting, canDetect, onBody, onPaint, templates, template, onTemplate }: Props) {
  // Body-proportion presets only make sense on the part-segmented sedan.
  const sedan = !!template.partsZones;
  return (
    <details className="personalize">
      <summary><Car size={18} aria-hidden="true" /> El teu cotxe</summary>
      <div className="personalize-body">
        {templates.length > 1 && (
          <label className="field">
            <span className="field-label">Model</span>
            <select className="model-select" value={template.id} onChange={e => onTemplate(e.target.value)}>
              {templates.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
        )}
        {sedan && <div className="field">
          <span className="field-label">Carrosseria</span>
          <div className="seg" role="group" aria-label="Tipus de carrosseria">
            {BODY_ORDER.map(b => (
              <button key={b} type="button" className={`seg-btn${body === b ? ' on' : ''}`} aria-pressed={body === b} onClick={() => onBody(b)}>
                {BODY_PRESETS[b].label}
              </button>
            ))}
          </div>
        </div>}

        <div className="field">
          <span className="field-label">Color</span>
          {canDetect && (
            <p className="detected small">
              {detecting
                ? <><Loader2 size={14} className="spin" aria-hidden="true" /> Detectant el color a les fotos…</>
                : detected
                  ? <><span className="dot" style={{ background: detected.hex }} aria-hidden="true" /> Color detectat a les fotos: <b>{detected.name}</b></>
                  : <span className="muted">No s'ha pogut detectar el color a les fotos.</span>}
            </p>
          )}
          <div className="swatches" role="group" aria-label="Color de la pintura">
            <button
              type="button"
              className={`swatch auto${paint === 'auto' ? ' on' : ''}`}
              aria-pressed={paint === 'auto'}
              onClick={() => onPaint('auto')}
              title={canDetect ? 'Automàtic (color detectat)' : 'Automàtic (gris plata)'}
            >
              <Sparkles size={16} aria-hidden="true" />
              <span className="sr-only">Automàtic</span>
            </button>
            {SWATCHES.map(s => (
              <button
                key={s.hex}
                type="button"
                className={`swatch${paint.toLowerCase() === s.hex ? ' on' : ''}`}
                style={{ background: s.hex }}
                aria-pressed={paint.toLowerCase() === s.hex}
                aria-label={s.name}
                title={s.name}
                onClick={() => onPaint(s.hex)}
              />
            ))}
          </div>
        </div>
        <p className="muted small">
          {sedan ? 'Aproximació visual: el mateix model 3D amb altres proporcions.' : 'Aproximació visual: un model net del mateix tipus, ajustat a la mida del teu cotxe.'}
          {template.attribution.text && <> {template.attribution.url
            ? <a href={template.attribution.url} target="_blank" rel="noreferrer">{template.attribution.text}</a>
            : template.attribution.text}</>}
        </p>
      </div>
    </details>
  );
}
