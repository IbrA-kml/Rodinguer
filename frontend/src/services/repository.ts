/**
 * Contrato de acceso a datos del frontend.
 *
 * Las páginas solo usan `repository` a través de este interfaz. Para conectar
 * la API real (`server/`) basta con escribir otra implementación —por ejemplo
 * `httpRepository.ts` con fetch + token de Auth0— y exportarla aquí en lugar
 * de `demoRepository`. Ninguna página tiene que cambiar.
 */
import type {
  Activity,
  AppNotification,
  Damage,
  DamageReviewStatus,
  Inspection,
  InspectionPatch,
  NewInspectionInput,
} from '@/data/types';
import { demoRepository } from './demoRepository';

export interface InspectionRepository {
  /** true mientras se sirvan datos ficticios. La UI lo muestra al usuario. */
  readonly isDemo: boolean;
  /** true cuando el servicio de detección de IA esté conectado. */
  readonly aiConnected: boolean;

  listInspections(): Promise<Inspection[]>;
  getInspection(id: string): Promise<Inspection | undefined>;
  createInspection(input: NewInspectionInput): Promise<Inspection>;
  updateInspection(id: string, patch: InspectionPatch): Promise<Inspection>;
  setDamageStatus(inspectionId: string, damageId: string, status: DamageReviewStatus): Promise<Damage>;
  addDamage(inspectionId: string, damage: Omit<Damage, 'id' | 'detectedAt'>): Promise<Damage>;
  listActivity(): Promise<Activity[]>;
  listNotifications(): Promise<AppNotification[]>;
  markNotificationsRead(): Promise<void>;

  /** Avisa cuando cambian los datos, para que las vistas se refresquen. */
  subscribe(listener: () => void): () => void;
}

export const repository: InspectionRepository = demoRepository;
