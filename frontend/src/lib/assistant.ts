/**
 * Cerebro local del Asistente Rodi: responde en catalán a partir de los datos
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

export const QUICK_QUESTIONS = ['Resum del diagnòstic', 'Quina roda cal canviar amb urgència?'] as const;

/** «Marca Modelo» sin huecos si falta alguno (datos reales de Tiger Data). */
export const vehicleName = (v: VehicleRecord['vehicle']) => [v.make, v.model].map((x) => x?.trim()).filter(Boolean).join(' ') || 'vehicle';

const SEV_WORD = { alta: 'alta', media: 'mitjana', baja: 'baixa' } as const;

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
  const pend = d.estado === 'pendiente_verificar' ? ', pendent de verificar' : '';
  return `${d.tipo} a ${zoneName(d.zona).toLowerCase()} (gravetat ${SEV_WORD[d.severidad]}${pend})`;
}

function tireLine(f: TireFact): string {
  if (f.min == null) return `${POSITION_LABEL[f.pos]}: sense mesurar.`;
  const where = f.zone ? ` a la zona ${f.zone.toLowerCase()}` : '';
  const extra = f.uneven ? ', amb desgast irregular' : '';
  return `${POSITION_LABEL[f.pos]}: ${formatMm(f.min)}${where}, vida útil ${pct(f.life)}, ${HEALTH_LABEL[f.health].toLowerCase()}${extra}.`;
}

function summary(r: VehicleRecord): string {
  const v = r.vehicle;
  const facts = tireFacts(r);
  const crit = facts.filter((f) => f.health === 'critical');
  const warn = facts.filter((f) => f.health === 'warn');
  const measured = facts.filter((f) => f.min != null);
  const parts = [`${vehicleName(v)}, matrícula ${v.plate}.`];

  if (!measured.length) parts.push('Encara no s’ha mesurat cap roda.');
  else if (crit.length) {
    parts.push(
      `${crit.length === 1 ? 'Una roda està' : `${crit.length} rodes estan`} per sota del mínim legal: ${crit
        .map((f) => `${POSITION_LABEL[f.pos].toLowerCase()} amb ${formatMm(f.min!)}`)
        .join(' i ')}.`,
    );
  } else parts.push('Cap roda està per sota del mínim legal.');
  if (warn.length) parts.push(`Canvi preventiu a ${warn.map((f) => POSITION_LABEL[f.pos].toLowerCase()).join(', ')}.`);

  const ds = damages(r);
  if (!r.ficha) parts.push('Encara no hi ha cap vídeo 360° per analitzar els danys de la carrosseria.');
  else if (!ds.length) parts.push('L’anàlisi 360° no ha trobat danys a la carrosseria.');
  else parts.push(`Danys 360°: ${ds.length}. ${ds.slice(0, 3).map(damageLine).join('; ')}.`);

  if (r.ficha?.zonas_sin_ver.length) parts.push(`Queden ${r.ficha.zonas_sin_ver.length} zones que no es veuen al vídeo.`);
  return parts.join(' ');
}

function urgentTire(r: VehicleRecord): string {
  const facts = tireFacts(r)
    .filter((f) => f.min != null)
    .sort((a, b) => a.min! - b.min!);
  if (!facts.length) return 'Encara no s’ha mesurat cap roda. Fes servir «Revisa el pneumàtic» per mesurar el dibuix.';
  const worst = facts[0];
  const crit = facts.filter((f) => f.health === 'critical');
  if (crit.length) {
    const others = crit.slice(1).map((f) => `${POSITION_LABEL[f.pos].toLowerCase()} (${formatMm(f.min!)})`);
    return (
      `Cal canviar amb urgència el ${POSITION_LABEL[worst.pos].toLowerCase()}: ${formatMm(worst.min!)}${worst.zone ? ` a la zona ${worst.zone.toLowerCase()}` : ''}, ` +
      `per sota del mínim legal de ${formatMm(LEGAL_MIN_MM)}.` +
      (others.length ? ` També està per sota del mínim el ${others.join(' i el ')}.` : '')
    );
  }
  if (worst.health === 'warn') {
    return (
      `No hi ha cap canvi urgent. El pneumàtic més gastat és el ${POSITION_LABEL[worst.pos].toLowerCase()} amb ${formatMm(worst.min!)}` +
      `${worst.uneven ? ' i desgast irregular' : ''}: convé fer un canvi preventiu` +
      `${worst.min! < PREVENTIVE_MM ? ` abans de baixar de ${formatMm(LEGAL_MIN_MM)}` : ''}.`
    );
  }
  return `No hi ha cap canvi urgent. El pneumàtic més gastat és el ${POSITION_LABEL[worst.pos].toLowerCase()} amb ${formatMm(worst.min!)}, encara en bon estat.`;
}

function tireByWords(q: string): TirePosition | null {
  const front = /davanter|delanter/.test(q);
  const rear = /posterior|darrer|traser/.test(q);
  const left = /esquerr|izquierd/.test(q);
  const right = /dret|derech/.test(q);
  if ((front || rear) && (left || right)) return `${front ? 'front' : 'rear'}_${left ? 'left' : 'right'}` as TirePosition;
  return null;
}

function damagesAnswer(r: VehicleRecord): string {
  if (!r.ficha) return 'Aquest vehicle encara no té cap vídeo 360°. Grava’n un i la IA marcarà els danys a l’esquema.';
  const ds = damages(r);
  if (!ds.length) return 'L’anàlisi 360° no ha trobat danys a la carrosseria.';
  return `Hi ha ${ds.length} ${ds.length === 1 ? 'dany' : 'danys'}: ${ds.map(damageLine).join('; ')}.`;
}

function workAnswer(r: VehicleRecord): string {
  const j = r.job;
  if (!j) return 'Aquest vehicle no és a la cua de treball d’avui.';
  const status = { en_cola: 'en cua', en_box: 'al box', listo: 'enllestit', scheduled: 'programada', in_inspection: 'en inspecció', waiting_client_approval: 'pendent d’aprovació del client', in_service: 'en servei' }[j.status];
  return `Se n’encarrega ${j.mechanic ?? 'encara ningú'}${j.bay != null ? `, box ${j.bay}` : ''}. Estat: ${status}.`;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Respuesta local a una pregunta del mecánico sobre el vehículo abierto. */
export function answer(question: string, r: VehicleRecord): string {
  const q = norm(question);
  // Una rueda concreta va primero: «¿cómo está el trasero derecho?» no es un resumen.
  const pos = tireByWords(q);
  if (pos) return tireLine(tireFacts(r).find((f) => f.pos === pos)!);
  if (/resum|diagnostic|estat general|estado general|com esta|como esta/.test(q)) return summary(r);
  if (/urgenc|urge|canviar|cambiar|pitjor|peor|gastad|legal/.test(q)) return urgentTire(r);
  if (/neumatic|roda|rodes|rueda|dibuix|dibujo|profunditat|profundidad|mm\b|mil[·l]?imetr|vida/.test(q)) return tireFacts(r).map(tireLine).join(' ');
  if (/dany|dano|cop|golpe|ratll|raya|abony|aboll|carrosser|carrocer|ficha|360/.test(q)) return damagesAnswer(r);
  if (/box|mecanic|feina|taller|bolsa|trabajo|qui/.test(q)) return workAnswer(r);
  return 'Et puc explicar l’estat dels pneumàtics, quin cal canviar amb urgència, els danys del vídeo 360° o qui porta el cotxe. Prova «Resum del diagnòstic».';
}

/** Texto para la voz: sin abreviaturas ni signos que la voz lea raro. */
export function forSpeech(text: string): string {
  return text
    .replace(/(\d+),(\d+) mm/g, '$1 coma $2 mil·límetres')
    .replace(/(\d+) %/g, '$1 per cent')
    .replace(/[«»]/g, '')
    .replace(/1 €/g, 'un euro');
}

/** Datos del vehículo para el agente conversacional (contexto, no un mensaje del usuario). */
export function vehicleContext(r: VehicleRecord): string {
  const v = r.vehicle;
  const lines = [
    `Vehicle obert al panell: ${vehicleName(v)}${v.year ? ` (${v.year})` : ''}, matrícula ${v.plate}.`,
    `Llindars: < ${formatMm(LEGAL_MIN_MM)} canvi urgent (mínim legal), < ${formatMm(PREVENTIVE_MM)} preventiu. La vida útil es mesura entre el mínim legal i 8 mm.`,
    'Pneumàtics:',
    ...tireFacts(r).map((f) => `- ${tireLine(f)}`),
    `Danys 360° (ficha.json): ${damagesAnswer(r)}`,
    `Feina del taller: ${workAnswer(r)}`,
    'Respon en català de manera breu i concreta, només amb aquestes dades.',
  ];
  return lines.join('\n');
}
