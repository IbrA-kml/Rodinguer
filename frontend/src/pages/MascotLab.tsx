import { Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RodiDoodle } from '@/components/assistant/RodiDoodle';
import { RodiMascot, type MascotState } from '@/components/assistant/RodiMascot';
import { cx } from '@/lib/format';

const STATES: [MascotState, string][] = [
  ['idle', 'Normal'],
  ['alert', 'Alerta'],
  ['talking', 'Parlant'],
];

/**
 * Visualizador de la mascota (/mascota): el Rodi dibujado a mano en grande, sus
 * estados y cómo quedaría en el botón y en el chat frente a la mascota actual.
 */
export default function MascotLab() {
  const [state, setState] = useState<MascotState>('idle');
  const [boil, setBoil] = useState(true);
  const [light, setLight] = useState(false);
  const voiceTimer = useRef<number>();

  const simulateVoice = () => {
    window.clearTimeout(voiceTimer.current);
    setState('talking');
    voiceTimer.current = window.setTimeout(() => setState('idle'), 3000);
  };
  useEffect(() => () => window.clearTimeout(voiceTimer.current), []);

  return (
    <main className={cx('lab', light && 'is-light')}>
      <header className="lab-head">
        <h1>En Rodi, la mascota de l’assistent</h1>
        <p>Traç a mà que tremola amb el color desplaçat. Prova els estats.</p>
      </header>

      <section className="lab-stage" aria-label="Vista gran">
        <RodiDoodle state={state} size={300} theme={light ? 'light' : 'dark'} boil={boil} />
      </section>

      <div className="lab-controls">
        <div className="lab-seg" role="radiogroup" aria-label="Estat">
          {STATES.map(([s, label]) => (
            <button key={s} type="button" role="radio" aria-checked={state === s} onClick={() => setState(s)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="lab-btn" onClick={simulateVoice}>
          <Volume2 aria-hidden /> Simula la veu durant 3 s
        </button>
        <label className="lab-check">
          <input type="checkbox" checked={boil} onChange={(e) => setBoil(e.target.checked)} /> Traç que tremola
        </label>
        <label className="lab-check">
          <input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} /> Fons clar
        </label>
      </div>

      <section className="lab-compare" aria-label="Al panell">
        {[
          { name: 'Dibuixada a mà · en ús', mascot: (s: number) => <RodiDoodle state={state} size={s} boil={boil} /> },
          { name: 'Plana · anterior', mascot: (s: number) => <RodiMascot state={state} size={s} /> },
        ].map(({ name, mascot }) => (
          <figure key={name} className="lab-card">
            <figcaption>{name}</figcaption>
            <div className="lab-row">
              <span className="lab-pill">
                <span className="lab-perch">{mascot(56)}</span>
                Assistent Rodi
              </span>
              <span className="lab-disc">{mascot(56)}</span>
            </div>
            <div className="lab-chathead">
              <span className="lab-mark">{mascot(34)}</span>
              <span className="lab-title">
                <strong>Assistent Rodi</strong>
                <span>4821 MTR · {state === 'talking' ? 'Parlant…' : 'Veu activa'}</span>
              </span>
              <Volume2 aria-hidden />
              <X aria-hidden />
            </div>
          </figure>
        ))}
      </section>
    </main>
  );
}
