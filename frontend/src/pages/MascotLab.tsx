import { Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RodiDoodle } from '@/components/assistant/RodiDoodle';
import { RodiMascot, type MascotState } from '@/components/assistant/RodiMascot';
import { cx } from '@/lib/format';

const STATES: [MascotState, string][] = [
  ['idle', 'Normal'],
  ['alert', 'Alerta'],
  ['talking', 'Hablando'],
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
        <h1>Rodi, la mascota del asistente</h1>
        <p>Trazo dibujado a mano que tiembla (line boil) y color desplazado del trazo. Prueba los estados.</p>
      </header>

      <section className="lab-stage" aria-label="Vista grande">
        <RodiDoodle state={state} size={300} theme={light ? 'light' : 'dark'} boil={boil} />
      </section>

      <div className="lab-controls">
        <div className="lab-seg" role="radiogroup" aria-label="Estado">
          {STATES.map(([s, label]) => (
            <button key={s} type="button" role="radio" aria-checked={state === s} onClick={() => setState(s)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="lab-btn" onClick={simulateVoice}>
          <Volume2 aria-hidden /> Simular voz 3 s
        </button>
        <label className="lab-check">
          <input type="checkbox" checked={boil} onChange={(e) => setBoil(e.target.checked)} /> Trazo que tiembla
        </label>
        <label className="lab-check">
          <input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} /> Fondo claro
        </label>
      </div>

      <section className="lab-compare" aria-label="En el panel">
        {[
          { name: 'Dibujada a mano · en uso', mascot: (s: number) => <RodiDoodle state={state} size={s} boil={boil} /> },
          { name: 'Plana · anterior', mascot: (s: number) => <RodiMascot state={state} size={s} /> },
        ].map(({ name, mascot }) => (
          <figure key={name} className="lab-card">
            <figcaption>{name}</figcaption>
            <div className="lab-row">
              <span className="lab-pill">
                <span className="lab-perch">{mascot(56)}</span>
                Asistente Rodi
              </span>
              <span className="lab-disc">{mascot(56)}</span>
            </div>
            <div className="lab-chathead">
              <span className="lab-mark">{mascot(34)}</span>
              <span className="lab-title">
                <strong>Asistente Rodi</strong>
                <span>4821 MTR · {state === 'talking' ? 'Hablando…' : 'Voz activa'}</span>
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
