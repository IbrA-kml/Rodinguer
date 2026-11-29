import { Loader2, Mic, RotateCcw, MicOff, SendHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { VehicleRecord } from '@/data/types';
import { QUICK_QUESTIONS, answer, forSpeech, needsAttention, vehicleContext, vehicleName } from '@/lib/assistant';
import { cx } from '@/lib/format';
import { getElevenConfig, speak, type ElevenConfig } from '@/services/eleven';
import { askGemini } from '@/services/gemini';
import type { AgentHandle } from './AgentBridge';
import { RodiDoodle } from './RodiDoodle';
import type { MascotState } from './RodiMascot';

const AgentBridge = lazy(() => import('./AgentBridge'));

type Msg = { id: number; role: 'user' | 'bot' | 'note'; text: string };
type AudioNote = 'blocked' | 'failed' | null;

const MUTE_KEY = 'rodi.assistantMuted';
let nextId = 1;

/**
 * Asistente Rodi: botón flotante abajo a la derecha y chat compacto con los datos
 * del vehículo abierto. Responde en local (o con el agente de ElevenLabs si está
 * configurado) y lee las respuestas en voz alta con ElevenLabs.
 */
export function AssistantDock({ record }: { record: VehicleRecord }) {
  const plate = record.vehicle.plate;
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [muted, setMuted] = useState(() => sessionStorage.getItem(MUTE_KEY) === '1');
  const [speaking, setSpeaking] = useState(false);
  /** El audio está sonando (no solo descargándose): la mascota habla. */
  const [playing, setPlaying] = useState(false);
  const [audioNote, setAudioNote] = useState<AudioNote>(null);
  const [config, setConfig] = useState<ElevenConfig>({ tts: false, agent: false, gemini: false });
  const [agent, setAgent] = useState<{ status: string; voice: boolean; speaking?: boolean; error?: string }>({
    status: 'disconnected',
    voice: false,
  });

  const agentRef = useRef<AgentHandle>(null);
  const audioCtl = useRef<AbortController | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const recordRef = useRef(record);
  recordRef.current = record;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const panelId = useId();
  const lastQ = useRef('');
  /** Memoria de Gemini: id de la última interacción (previous_interaction_id). */
  const geminiId = useRef<string | null>(null);
  /** De dónde salió la última respuesta: Gemini o el asistente local de respaldo. */
  const [source, setSource] = useState<'gemini' | 'local' | null>(null);

  useEffect(() => {
    getElevenConfig().then(setConfig);
  }, []);

  const push = useCallback((role: Msg['role'], text: string) => setMsgs((m) => [...m, { id: nextId++, role, text }]), []);

  // Al cambiar de vehículo con la conversación empezada, se marca en el chat.
  const lastPlate = useRef(plate);
  useEffect(() => {
    if (lastPlate.current === plate) return;
    lastPlate.current = plate;
    geminiId.current = null; // otro coche: conversación nueva para Gemini
    setMsgs((m) => (m.length ? [...m, { id: nextId++, role: 'note', text: `Ahora: ${plate}` }] : m));
  }, [plate]);

  const stopAudio = () => {
    audioCtl.current?.abort();
    audioCtl.current = null;
    setSpeaking(false);
    setPlaying(false);
  };

  const say = useCallback(
    async (text: string) => {
      if (mutedRef.current || !config.tts) return;
      audioCtl.current?.abort();
      const ctl = new AbortController();
      audioCtl.current = ctl;
      setSpeaking(true);
      const result = await speak(forSpeech(text), ctl.signal, (on) => audioCtl.current === ctl && setPlaying(on));
      if (audioCtl.current !== ctl) return;
      audioCtl.current = null;
      setSpeaking(false);
      if (result === 'blocked' || result === 'failed') setAudioNote(result);
      else if (result === 'played') setAudioNote(null);
    },
    [config.tts],
  );

  const reply = useCallback(
    (text: string) => {
      setThinking(false);
      push('bot', text);
      void say(text);
    },
    [push, say],
  );

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || thinking) return;
    push('user', q);
    lastQ.current = q;
    setDraft('');
    setThinking(true);
    if (config.agent && agentRef.current) {
      try {
        await agentRef.current.send(q);
        return; // la respuesta llega por onAgentText
      } catch {
        /* sin agente: responde el asistente local */
      }
    }
    if (config.gemini) {
      const forPlate = recordRef.current.vehicle.plate;
      try {
        const g = await askGemini(q, vehicleContext(recordRef.current), geminiId.current);
        if (recordRef.current.vehicle.plate !== forPlate) return; // se cambió de coche mientras pensaba
        geminiId.current = g.id;
        setSource('gemini');
        reply(g.text);
        return;
      } catch {
        /* Gemini saturado o sin red: responde el asistente local */
      }
    }
    setSource(config.gemini ? 'local' : null);
    // Pausa corta para que la respuesta no aparezca de golpe.
    window.setTimeout(() => reply(answer(q, recordRef.current)), 320);
  };

  /** «Nueva sesión»: borra la conversación y la memoria de Gemini. */
  const newSession = () => {
    stopAudio();
    agentRef.current?.stop();
    geminiId.current = null;
    setMsgs([]);
    setThinking(false);
    setSource(null);
    inputRef.current?.focus();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(draft);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sessionStorage.setItem(MUTE_KEY, next ? '1' : '0');
    if (next) stopAudio();
    setAudioNote(null);
  };

  const toggleVoice = async () => {
    if (!agentRef.current) return;
    if (agent.voice && agent.status !== 'disconnected') return agentRef.current.stop();
    stopAudio();
    try {
      await agentRef.current.startVoice();
    } catch {
      push('note', 'No tens permís per utilitzar el micròfon. Pots continuar escrivint.');
    }
  };

  const close = useCallback(() => {
    setOpen(false);
    audioCtl.current?.abort();
    audioCtl.current = null;
    setSpeaking(false);
    setPlaying(false);
    agentRef.current?.stop();
    returnFocus.current = true;
  }, []);

  // El foco vuelve al botón cuando el chat ya se ha cerrado (en móvil está oculto mientras tanto).
  const returnFocus = useRef(false);
  useEffect(() => {
    if (!open && returnFocus.current) {
      returnFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, thinking]);

  useEffect(() => () => audioCtl.current?.abort(), []);

  // Si el agente falla o no contesta en 12 s, responde el asistente local.
  useEffect(() => {
    if (!thinking || !config.agent) return;
    if (agent.status === 'error') return reply(answer(lastQ.current, recordRef.current));
    const t = window.setTimeout(() => reply(answer(lastQ.current, recordRef.current)), 12_000);
    return () => window.clearTimeout(t);
  }, [thinking, agent.status, config.agent, reply]);

  const [hop, setHop] = useState(0);
  const mascot: MascotState = playing || agent.speaking ? 'talking' : needsAttention(record) ? 'alert' : 'idle';

  const voiceLive = agent.voice && (agent.status === 'connected' || agent.status === 'connecting');
  const status = voiceLive
    ? agent.status === 'connecting'
      ? 'S’està connectant el micròfon…'
      : 'Escoltant…'
    : speaking
      ? 'Parlant…'
      : thinking && config.gemini
        ? 'Gemini està pensant…'
        : source === 'local'
          ? 'Gemini està ocupat. Resposta local.'
          : audioNote === 'blocked'
            ? 'Àudio bloquejat. Només text.'
            : audioNote === 'failed'
              ? 'Veu no disponible. Només text.'
              : !config.tts
                ? 'Només text'
                : muted
                  ? 'Veu silenciada'
                  : 'Veu activa';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cx('assist-trigger', open && 'is-open')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setHop((n) => n + 1);
          if (open) close();
          else setOpen(true);
        }}
      >
        {/* key: cada clic reinicia el saltito */}
        <span key={hop} className={cx('assist-perch', hop > 0 && 'is-hop')}>
          <RodiDoodle state={mascot} size={56} />
        </span>
        <span className="assist-trigger-label">Assistent Rodi</span>
      </button>

      {open && (
        <section id={panelId} className="assist" role="dialog" aria-modal="false" aria-label="Assistent Rodi">
          <header className="assist-head">
            <span className="assist-mark" aria-hidden>
              <RodiDoodle state={mascot} size={34} />
            </span>
            <span className="assist-title">
              <strong>Assistent Rodi</strong>
              <span className="num">
                {plate} · <span aria-live="polite">{status}</span>
              </span>
            </span>
            <button
              type="button"
              className="assist-icon"
              aria-label="Nova sessió"
              title="Nova sessió"
              disabled={msgs.length === 0}
              onClick={newSession}
            >
              <RotateCcw aria-hidden />
            </button>
            {config.tts && (
              <button
                type="button"
                className="assist-icon"
                aria-pressed={!muted}
                aria-label={muted ? 'Activa la veu' : 'Silencia la veu'}
                title={muted ? 'Activa la veu' : 'Silencia la veu'}
                onClick={toggleMute}
              >
                {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
              </button>
            )}
            <button type="button" className="assist-icon" aria-label="Tanca l’assistent" onClick={close}>
              <X aria-hidden />
            </button>
          </header>

          <div className="assist-log" ref={logRef} aria-live="polite">
            {/* Rodi de cuerpo entero: se presenta y se queda arriba de la conversación */}
            <div className={cx('assist-stage', msgs.length > 0 && 'is-small')}>
              <RodiDoodle state={mascot} size={msgs.length ? 92 : 136} full />
              {msgs.length === 0 && (
                <p className="assist-hello">
                  Soc en Rodi. Pregunta’m pel {vehicleName(record.vehicle)}: rodes, profunditat del dibuix o danys del vídeo 360°.
                </p>
              )}
            </div>
            {msgs.map((m) =>
              m.role === 'note' ? (
                <p key={m.id} className="assist-note num">
                  {m.text}
                </p>
              ) : (
                <p key={m.id} className={cx('assist-msg', m.role === 'user' ? 'is-user' : 'is-bot')}>
                  {m.text}
                </p>
              ),
            )}
            {thinking && (
              <p className="assist-msg is-bot is-thinking" aria-label="Pensant">
                <span />
                <span />
                <span />
              </p>
            )}
          </div>

          <div className="assist-chips">
            {QUICK_QUESTIONS.map((q) => (
              <button key={q} type="button" className="assist-chip" disabled={thinking} onClick={() => void ask(q)}>
                {q}
              </button>
            ))}
          </div>

          <form className="assist-form" onSubmit={onSubmit}>
            <label className="sr-only" htmlFor={`${panelId}-q`}>
              Pregunta a l’assistent
            </label>
            <input
              ref={inputRef}
              id={`${panelId}-q`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Pregunta per una roda o un dany…"
              autoComplete="off"
              enterKeyHint="send"
            />
            {config.agent && (
              <button
                type="button"
                className={cx('assist-icon', 'assist-mic', voiceLive && 'is-live')}
                aria-pressed={voiceLive}
                aria-label={voiceLive ? 'Acaba la conversa de veu' : 'Parla amb l’assistent'}
                onClick={() => void toggleVoice()}
              >
                {voiceLive ? <MicOff aria-hidden /> : <Mic aria-hidden />}
              </button>
            )}
            <button type="submit" className="assist-send" aria-label="Envia" disabled={!draft.trim() || thinking}>
              {thinking ? <Loader2 className="spin" aria-hidden /> : <SendHorizontal aria-hidden />}
            </button>
          </form>
        </section>
      )}

      {config.agent && open && (
        <Suspense fallback={null}>
          <AgentBridge
            handle={agentRef}
            context={vehicleContext(record)}
            onAgentText={(text, voice) => {
              setThinking(false);
              push('bot', text);
              if (!voice) void say(text); // en voz, el agente ya habla con su propia voz
            }}
            onUserVoice={(text) => push('user', text)}
            onState={setAgent}
          />
        </Suspense>
      )}
    </>
  );
}
