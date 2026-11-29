/**
 * Cerebro local del Asistente Rodi: responde en español a partir de los datos
 * del vehículo abierto (neumáticos y ficha.json), sin inventar nada. Si hay un
 * agente conversacional de ElevenLabs configurado, `vehicleContext` le pasa los
 * mismos datos y es el agente quien contesta.
 */
import type { Dano, TirePosition, VehicleRecord } from '@/data/types';
import { formatMm } from './format';
import {
  HEALTH_LABEL,
  LEGAL_MIN_MM,
  POSITIONS,
  POSITION_LABEL,
  PREVENTIVE_MM,
  ZONES,
  isUneven,
  lifeRatio,
  minDepth,
  tireHealth,
} from './tires';
import { zoneName } from '@/components/panel/VehicleDiagram';

export const QUICK_QUESTIONS = ['Resumen del diagnóstico', '¿Qué rueda urge cambiar?'] as const;

/** «Marca Modelo» sin huecos si falta alguno (datos reales de Tiger Data). */
export const vehicleName = (v: VehicleRecord['vehicle']) => [v.make, v.model].map((x) => x?.trim()).filter(Boolean).join(' ') || 'vehículo';

const SEV_WORD = { alta: 'alta', media: 'media', baja: 'baja' } as const;

/** Nombre completo de una zona para leerlo en voz alta (sin abreviaturas). */
function longZone(z: string): string {
  if (!z.includes('_')) return zoneName(z);
  const [first, ...rest] = z.split('_');
  const fem = /a$/.test(first);
  const words = rest.map((w) =>
    w === 'izq' ? (fem ? 'izquierda' : 'izquierdo') : w === 'dch' ? (fem ? 'derecha' : 'derecho') : w,
  );
  return [first[0].toUpperCase() + first.slice(1), ...words].join(' ');
}

interface TireFact {
  pos: TirePosition;
  min: number | null;
  zone: string | null;
  life: number | null;
  health: ReturnType<typeof tireHealth>;
  uneven: boolean;
}

function tireFacts(r: VehicleRecord): TireFact[] {
  return POSITIONS.map((pos) => {
    const t = r.tires[pos].tread_depth;
    const min = minDepth(t);
    const zone = min == null ? null : (ZONES.find(([k]) => t[k] === min)?.[1] ?? null);
    const life = lifeRatio(t);
    return { pos, min, zone, life, health: tireHealth(t), uneven: isUneven(t) };
  });
}

/** Vida útil a partir de la cual la mascota se alarma (15 %). */
export const ALERT_LIFE = 0.15;

/** true si hay una rueda con vida ≤ 15 % o un daño de severidad alta: la mascota se alarma. */
export function needsAttention(r: VehicleRecord): boolean {
  const tire = POSITIONS.some((p) => {
    const life = lifeRatio(r.tires[p].tread_depth);
    return life != null && life <= ALERT_LIFE;
  });
  return tire || (r.ficha?.danos ?? []).some((d) => d.severidad === 'alta');
}

const pct = (life: number | null) => (life == null ? '—' : `${Math.round(life * 100)} %`);

function damages(r: VehicleRecord): Dano[] {
  const order = { alta: 0, media: 1, baja: 2 };
  return [...(r.ficha?.danos ?? [])].sort((a, b) => order[a.severidad] - order[b.severidad]);
}

function damageLine(d: Dano): string {
  const pend = d.estado === 'pendiente_verificar' ? ', pendiente de verificar' : '';
  return `${d.tipo} en ${longZone(d.zona).toLowerCase()} (severidad ${SEV_WORD[d.severidad]}${pend})`;
}

function tireLine(f: TireFact): string {
  if (f.min == null) return `${POSITION_LABEL[f.pos]}: sin medir.`;
  const where = f.zone ? ` en la zona ${f.zone.toLowerCase()}` : '';
  const extra = f.uneven ? ', con desgaste irregular' : '';
  return `${POSITION_LABEL[f.pos]}: ${formatMm(f.min)}${where}, vida útil ${pct(f.life)}, ${HEALTH_LABEL[f.health].toLowerCase()}${extra}.`;
}

function summary(r: VehicleRecord): string {
  const v = r.vehicle;
  const facts = tireFacts(r);
  const crit = facts.filter((f) => f.health === 'critical');
  const warn = facts.filter((f) => f.health === 'warn');
  const measured = facts.filter((f) => f.min != null);
  const parts = [`${vehicleName(v)}, matrícula ${v.plate}.`];

  if (!measured.length) parts.push('Aún no hay ninguna rueda medida.');
  else if (crit.length) {
    parts.push(
      `${crit.length === 1 ? 'Una rueda está' : `${crit.length} ruedas están`} por debajo del mínimo legal: ${crit
        .map((f) => `${POSITION_LABEL[f.pos].toLowerCase()} con ${formatMm(f.min!)}`)
        .join(' y ')}.`,
    );
  } else parts.push('Ninguna rueda está por debajo del mínimo legal.');
  if (warn.length) parts.push(`Cambio preventivo en ${warn.map((f) => POSITION_LABEL[f.pos].toLowerCase()).join(', ')}.`);

  const ds = damages(r);
  if (!r.ficha) parts.push('Todavía no hay vídeo 360°, así que no hay daños de carrocería analizados.');
  else if (!ds.length) parts.push('El análisis 360° no ha encontrado daños en la carrocería.');
  else parts.push(`Daños 360°: ${ds.length}. ${ds.slice(0, 3).map(damageLine).join('; ')}.`);

  if (r.ficha?.zonas_sin_ver.length) parts.push(`Quedan ${r.ficha.zonas_sin_ver.length} zonas sin ver en el vídeo.`);
  return parts.join(' ');
}

function urgentTire(r: VehicleRecord): string {
  const facts = tireFacts(r)
    .filter((f) => f.min != null)
    .sort((a, b) => a.min! - b.min!);
  if (!facts.length) return 'No hay ninguna rueda medida todavía. Usa «Revisar neumático» para medir el dibujo con la moneda de 1 €.';
  const worst = facts[0];
  const crit = facts.filter((f) => f.health === 'critical');
  if (crit.length) {
    const others = crit.slice(1).map((f) => `${POSITION_LABEL[f.pos].toLowerCase()} (${formatMm(f.min!)})`);
    return (
      `Urge cambiar el ${POSITION_LABEL[worst.pos].toLowerCase()}: ${formatMm(worst.min!)}${worst.zone ? ` en la zona ${worst.zone.toLowerCase()}` : ''}, ` +
      `por debajo del mínimo legal de ${formatMm(LEGAL_MIN_MM)}.` +
      (others.length ? ` También está bajo el mínimo el ${others.join(' y el ')}.` : '')
    );
  }
  if (worst.health === 'warn') {
    return (
      `Ninguna es urgente. La más gastada es el ${POSITION_LABEL[worst.pos].toLowerCase()} con ${formatMm(worst.min!)}` +
      `${worst.uneven ? ' y desgaste irregular' : ''}: conviene un cambio preventivo` +
      `${worst.min! < PREVENTIVE_MM ? ` antes de bajar de ${formatMm(LEGAL_MIN_MM)}` : ''}.`
    );
  }
  return `Ninguna rueda urge. La más gastada es el ${POSITION_LABEL[worst.pos].toLowerCase()} con ${formatMm(worst.min!)}, todavía en estado correcto.`;
}

function tireByWords(q: string): TirePosition | null {
  const front = /delanter/.test(q);
  const rear = /traser/.test(q);
  const left = /izquierd/.test(q);
  const right = /derech/.test(q);
  if ((front || rear) && (left || right)) return `${front ? 'front' : 'rear'}_${left ? 'left' : 'right'}` as TirePosition;
  return null;
}

function damagesAnswer(r: VehicleRecord): string {
  if (!r.ficha) return 'Este vehículo aún no tiene vídeo 360°. Graba uno y la IA marcará los daños en el esquema.';
  const ds = damages(r);
  if (!ds.length) return 'El análisis 360° no ha encontrado daños en la carrocería.';
  return `Hay ${ds.length} ${ds.length === 1 ? 'daño' : 'daños'}: ${ds.map(damageLine).join('; ')}.`;
}

function workAnswer(r: VehicleRecord): string {
  const j = r.job;
  if (!j) return 'Este vehículo no está en la bolsa de trabajo de hoy.';
  const status = { en_cola: 'en cola', en_box: 'en el box', listo: 'listo' }[j.status];
  return `Lo lleva ${j.mechanic ?? 'nadie todavía'}${j.bay != null ? `, box ${j.bay}` : ''}. Estado: ${status}.`;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Respuesta local a una pregunta del mecánico sobre el vehículo abierto. */
export function answer(question: string, r: VehicleRecord): string {
  const q = norm(question);
  // Una rueda concreta va primero: «¿cómo está el trasero derecho?» no es un resumen.
  const pos = tireByWords(q);
  if (pos) return tireLine(tireFacts(r).find((f) => f.pos === pos)!);
  if (/resumen|diagnostic|estado general|como esta/.test(q)) return summary(r);
  if (/urge|cambiar|peor|gastad|legal/.test(q)) return urgentTire(r);
  if (/neumatic|rueda|dibujo|profundidad|mm\b|milimetr|vida/.test(q)) return tireFacts(r).map(tireLine).join(' ');
  if (/dano|golpe|raya|aboll|carrocer|ficha|360/.test(q)) return damagesAnswer(r);
  if (/box|mecanic|bolsa|trabajo|quien/.test(q)) return workAnswer(r);
  return 'Puedo contarte el estado de las ruedas, qué rueda urge cambiar, los daños del vídeo 360° o quién lleva el coche. Prueba con «Resumen del diagnóstico».';
}

/** Texto para la voz: sin abreviaturas ni signos que la voz lea raro. */
export function forSpeech(text: string): string {
  return text
    .replace(/(\d+),(\d+) mm/g, '$1 coma $2 milímetros')
    .replace(/(\d+) %/g, '$1 por ciento')
    .replace(/[«»]/g, '')
    .replace(/1 €/g, 'un euro');
}

/** Datos del vehículo para el agente conversacional (contexto, no un mensaje del usuario). */
export function vehicleContext(r: VehicleRecord): string {
  const v = r.vehicle;
  const lines = [
    `Vehículo abierto en el panel: ${vehicleName(v)}${v.year ? ` (${v.year})` : ''}, matrícula ${v.plate}.`,
    `Umbrales: < ${formatMm(LEGAL_MIN_MM)} cambio urgente (mínimo legal), < ${formatMm(PREVENTIVE_MM)} preventivo; vida útil medida entre el mínimo legal y 8 mm.`,
    'Neumáticos:',
    ...tireFacts(r).map((f) => `- ${tireLine(f)}`),
    `Daños 360° (ficha.json): ${damagesAnswer(r)}`,
    `Bolsa de trabajo: ${workAnswer(r)}`,
    'Responde en español, breve y concreto, solo con estos datos.',
  ];
  return lines.join('\n');
}
