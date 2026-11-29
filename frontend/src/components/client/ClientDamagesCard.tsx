import { Check, ChevronDown, Lock, MapPin, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/Button';
import { MARKABLE_ZONES, zoneName } from '@/components/panel/VehicleDiagram';
import type { Dano, Ficha, Severidad } from '@/data/types';
import { damageTitle, isReference, isSure, mainSource, pct } from '@/lib/damageSources';
import { cx } from '@/lib/format';
import { danoKey, reportKey, verdictMap, type DamageFeedback, type Verdict } from '@/services/damageFeedback';

const SEV: Record<Severidad, string> = { alta: 'Greu', media: 'Mitjana', baja: 'Lleu' };

export interface DraftPoint {
  zona: string;
  u: number;
  v: number;
}

/**
 * Danys del cotxe vistos pel client: els que ha trobat la IA (o l'informe de Rodi), amb
 * «Accepta / Refuta», i els que ell mateix afegeix (per text o deixant un punt a l'esquema).
 * Va amb les opinions del taller, que el client veu al costat de cada problema.
 */
export function ClientDamagesCard({
  videoId,
  ficha,
  fichaIa,
  feedback,
  draft,
  placing,
  onStartPlacing,
  onClearDraft,
  onVerdict,
  onAdd,
  onDelete,
  locked = false,
}: {
  videoId: string | null;
  ficha: Ficha | null;
  fichaIa: Ficha | null;
  feedback: DamageFeedback;
  draft: DraftPoint | null;
  placing: boolean;
  onStartPlacing: () => void;
  onClearDraft: () => void;
  onVerdict: (key: string, verdict: Verdict | null) => Promise<void>;
  onAdd: (r: { zona: string; u: number; v: number; descripcion: string; severidad: Severidad }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** Revisió tancada (informe enviat): només es poden veure. */
  locked?: boolean;
}) {
  const votes = verdictMap(feedback.verdicts);
  const main = mainSource(ficha);
  const detected: { key: string; d: Dano }[] = [
    ...(ficha?.danos ?? []).map((d) => ({ key: danoKey(videoId, main, d.id), d })),
    // modo referencia: també el que ha vist la IA (va amb el criteri del 50 %)
    ...(isReference(ficha) ? (fichaIa?.danos ?? []) : []).map((d) => ({ key: danoKey(videoId, 'ia', d.id), d })),
  ];
  const sure = detected.filter((x) => isSure(x.d));
  const maybe = detected.filter((x) => !isSure(x.d));
  const [showMaybe, setShowMaybe] = useState(false);

  const [open, setOpen] = useState(false);
  const [zona, setZona] = useState('');
  const [text, setText] = useState('');
  const [sev, setSev] = useState<Severidad>('media');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zone = draft?.zona ?? zona;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!zone) return setError('Tria la zona o marca el punt a l’esquema.');
    if (!text.trim()) return setError('Explica breument què hi ha.');
    setBusy(true);
    setError(null);
    try {
      await onAdd({ zona: zone, u: draft?.u ?? 0.5, v: draft?.v ?? 0.5, descripcion: text.trim(), severidad: sev });
      setText('');
      setZona('');
      setSev('media');
      onClearDraft();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’ha pogut desar.');
    } finally {
      setBusy(false);
    }
  };

  const row = ({ key, d }: { key: string; d: Dano }) => {
    const v = votes.get(key);
    return (
      <li key={key} className="cd-row">
        <span className={cx('sev-dot', `is-${d.severidad}`)} aria-hidden />
        <span className="cd-text">
          <strong>{damageTitle(d)}</strong>
          <span>
            {zoneName(d.zona)}
            {d.metodo_zona !== 'referencia' && <> · <span className="num">{pct(d.confianza)}</span></>}
            {v?.taller && <> · <span className={cx('verdict-tag', `is-${v.taller.verdict}`)}>Taller: {v.taller.verdict === 'accepta' ? 'confirmat' : 'descartat'}</span></>}
          </span>
        </span>
        {locked ? (
          v?.cliente && <span className={cx('verdict-tag', `is-${v.cliente.verdict}`)}>{v.cliente.verdict === 'accepta' ? 'Acceptat' : 'Refutat'}</span>
        ) : (
          <VerdictButtons value={v?.cliente?.verdict ?? null} onChange={(x) => onVerdict(key, x)} />
        )}
      </li>
    );
  };

  return (
    <section className="cl-card cl-section cd-card" aria-labelledby="cd-title" data-enter="card">
      <div className="cl-section-head">
        <h2 id="cd-title">Danys del teu cotxe</h2>
        <span className="cd-count num">{sure.length + feedback.reports.length}</span>
      </div>
      {locked ? (
        <p className="locked-note">
          <Lock aria-hidden /> Revisió tancada: el taller ja t’ha enviat l’informe i els danys no es poden modificar.
        </p>
      ) : (
        <p className="cd-intro">Digues si hi estàs d’acord. El taller veu la teva resposta.</p>
      )}

      {detected.length === 0 && feedback.reports.length === 0 && <p className="cd-empty">Encara no hi ha cap dany detectat.</p>}
      {sure.length > 0 && <ul className="cd-list">{sure.map(row)}</ul>}

      {maybe.length > 0 && (
        <div className="cd-maybe">
          <button type="button" className="cd-maybe-head" aria-expanded={showMaybe} onClick={() => setShowMaybe((s) => !s)}>
            <span>
              <strong>{maybe.length} possibles</strong> · confiança &lt; 50 %, el taller ho revisarà a ull
            </span>
            <ChevronDown aria-hidden />
          </button>
          {showMaybe && <ul className="cd-list">{maybe.map(row)}</ul>}
        </div>
      )}

      {feedback.reports.length > 0 && (
        <>
          <h3 className="cd-sub">Afegits per tu</h3>
          <ul className="cd-list">
            {feedback.reports.map((r) => {
              const t = votes.get(reportKey(r.id))?.taller;
              return (
                <li key={r.id} className="cd-row is-client">
                  <span className="cd-client-dot" aria-hidden />
                  <span className="cd-text">
                    <strong>{r.descripcion}</strong>
                    <span>
                      {zoneName(r.zona)} · {SEV[r.severidad]}
                      {t && <> · <span className={cx('verdict-tag', `is-${t.verdict}`)}>Taller: {t.verdict === 'accepta' ? 'confirmat' : 'descartat'}</span></>}
                    </span>
                  </span>
                  {!locked && (
                    <button type="button" className="icon-btn cd-del" aria-label={`Esborra «${r.descripcion}»`} onClick={() => onDelete(r.id)}>
                      <Trash2 aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {locked ? null : !open ? (
        <Button variant="secondary" icon={<Plus />} onClick={() => setOpen(true)}>
          Afegeix un dany que no surt
        </Button>
      ) : (
        <form className="cd-form" onSubmit={submit}>
          <div className="cd-place">
            <span
              className={cx('cd-pin', draft && 'is-set')}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-rodi-pin', '1');
                e.dataTransfer.effectAllowed = 'copy';
              }}
              title="Arrossega’l fins al dibuix del cotxe"
            >
              <MapPin aria-hidden />
            </span>
            <div className="cd-place-text">
              {draft ? (
                <>
                  <strong>{zoneName(draft.zona)}</strong>
                  <button type="button" className="link-btn" onClick={onClearDraft}>
                    Treu el punt
                  </button>
                </>
              ) : (
                <>
                  <strong>Arrossega el punt fins al dibuix</strong>
                  <button type="button" className={cx('link-btn', placing && 'is-on')} onClick={onStartPlacing}>
                    {placing ? 'Toca on és el dany…' : 'o toca per marcar-lo'}
                  </button>
                </>
              )}
            </div>
          </div>

          <label className="cd-field">
            <span>Zona</span>
            <select value={zone} onChange={(e) => (onClearDraft(), setZona(e.target.value))} required>
              <option value="">Tria la zona…</option>
              {MARKABLE_ZONES().map(([z, name]) => (
                <option key={z} value={z}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="cd-field">
            <span>Què hi ha?</span>
            <textarea rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: ratllada a la maneta, bony petit sota el pilot…" />
          </label>

          <div className="cd-field" role="radiogroup" aria-label="Gravetat">
            <span>Gravetat</span>
            <div className="cd-sev">
              {(['baja', 'media', 'alta'] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={sev === k} className={cx(sev === k && 'is-on', `is-${k}`)} onClick={() => setSev(k)}>
                  {SEV[k]}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="cd-actions">
            <Button type="submit" loading={busy} icon={<Plus />}>
              Afegeix-lo
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false);
                onClearDraft();
                setError(null);
              }}
            >
              Cancel·la
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function VerdictButtons({ value, onChange }: { value: Verdict | null; onChange: (v: Verdict | null) => void }) {
  return (
    <span className="cd-verdict" role="group" aria-label="Hi estàs d’acord?">
      <button type="button" className={cx('is-accepta', value === 'accepta' && 'is-on')} aria-pressed={value === 'accepta'} title="Accepta: sí, hi és" onClick={() => onChange(value === 'accepta' ? null : 'accepta')}>
        <Check aria-hidden />
        <span className="sr-only">Accepta</span>
      </button>
      <button type="button" className={cx('is-refuta', value === 'refuta' && 'is-on')} aria-pressed={value === 'refuta'} title="Refuta: no hi és" onClick={() => onChange(value === 'refuta' ? null : 'refuta')}>
        <X aria-hidden />
        <span className="sr-only">Refuta</span>
      </button>
    </span>
  );
}
