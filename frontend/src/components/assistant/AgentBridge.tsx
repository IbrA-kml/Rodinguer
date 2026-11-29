/**
 * Sesión con el agente conversacional de ElevenLabs (solo si el servidor tiene
 * ELEVENLABS_AGENT_ID). Se carga bajo demanda para no engordar el panel.
 *
 * - Texto: sesión `textOnly` por WebSocket; el chat la abre con el primer mensaje.
 * - Voz: sesión con micrófono; el agente habla con su propia voz.
 * Los datos del vehículo se envían como contexto al conectar y al cambiar de matrícula.
 */
import { ConversationProvider, useConversationControls, useConversationMode, useConversationStatus } from '@elevenlabs/react';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { getSignedUrl } from '@/services/eleven';

export interface AgentHandle {
  send: (text: string) => Promise<void>;
  startVoice: () => Promise<void>;
  stop: () => void;
}

export interface AgentBridgeProps {
  handle: Ref<AgentHandle>;
  context: string;
  onAgentText: (text: string, voice: boolean) => void;
  onUserVoice: (text: string) => void;
  onState: (state: { status: string; voice: boolean; speaking?: boolean; error?: string }) => void;
}

function Inner({
  handle,
  context,
  onState,
  voice,
  queue,
}: Pick<AgentBridgeProps, 'handle' | 'context' | 'onState'> & { voice: { current: boolean }; queue: { current: string[] } }) {
  const { startSession, endSession, sendUserMessage, sendContextualUpdate } = useConversationControls();
  const { status, message } = useConversationStatus();
  const contextRef = useRef(context);
  contextRef.current = context;

  // Al conectar: contexto del vehículo y los mensajes que esperaban la conexión.
  useEffect(() => {
    if (status !== 'connected') return;
    sendContextualUpdate(contextRef.current);
    for (const text of queue.current.splice(0)) sendUserMessage(text);
  }, [status, queue, sendContextualUpdate, sendUserMessage]);

  // Cambio de vehículo con la sesión abierta.
  useEffect(() => {
    if (status === 'connected') sendContextualUpdate(context);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context]);

  const { isSpeaking } = useConversationMode();
  useEffect(
    () => onState({ status, voice: voice.current, speaking: status === 'connected' && voice.current && isSpeaking, error: status === 'error' ? message : undefined }),
    [status, message, voice, onState, isSpeaking],
  );

  useEffect(() => () => endSession(), [endSession]);

  const statusRef = useRef(status);
  statusRef.current = status;

  useImperativeHandle(
    handle,
    () => ({
      async send(text) {
        if (statusRef.current === 'connected') return sendUserMessage(text);
        queue.current.push(text);
        if (statusRef.current === 'connecting') return;
        voice.current = false;
        startSession({ signedUrl: await getSignedUrl(), textOnly: true });
      },
      async startVoice() {
        if (statusRef.current !== 'disconnected' && statusRef.current !== 'error') endSession();
        // El permiso del micrófono se pide antes de abrir la sesión: si se niega, no se conecta.
        await navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((t) => t.stop()));
        voice.current = true;
        startSession({ signedUrl: await getSignedUrl(), textOnly: false });
      },
      stop() {
        voice.current = false;
        endSession();
      },
    }),
    [startSession, endSession, sendUserMessage, queue, voice],
  );
  return null;
}

export default function AgentBridge({ handle, context, onAgentText, onUserVoice, onState }: AgentBridgeProps) {
  const voice = useRef(false);
  const queue = useRef<string[]>([]);
  return (
    <ConversationProvider
      onMessage={(m) => {
        if (m.role === 'agent') onAgentText(m.message, voice.current);
        else if (voice.current) onUserVoice(m.message);
      }}
      onError={(e) => console.warn('[asistente] agente:', e)}
    >
      <Inner handle={handle} context={context} onState={onState} voice={voice} queue={queue} />
    </ConversationProvider>
  );
}
