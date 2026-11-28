export type UserRole = 'cliente' | 'mecanico' | 'admin';

export interface RodiUser {
  sub: string;
  name: string;
  email: string;
  picture?: string;
  role: UserRole;
  roles: UserRole[];
  permissions: string[];
  workshopId?: string | null;
  isDemo: boolean;
}

export interface TireHealthItem {
  position: 'front_left' | 'front_right' | 'rear_left' | 'rear_right';
  label: string;
  brand: string;
  size: string;
  dot: string;
  innerMm: number;
  centerMm: number;
  outerMm: number;
  minMm: number;
  status: 'optimal' | 'warning' | 'critical';
}

export const ROLE_METADATA: Record<
  UserRole,
  {
    title: string;
    badge: string;
    accent: string;
    summary: string;
    permissions: string[];
    demoEmail: string;
    demoName: string;
  }
> = {
  cliente: {
    title: 'Cliente',
    badge: 'Propietario',
    accent: '#22c55e',
    summary: 'Consulta el visor 3D de tus neumáticos, historial de desgaste y aprueba recomendaciones del Agente IA.',
    permissions: [
      'read:own_vehicles',
      'read:own_inspections',
      'approve:ai_actions',
      'invoke:ai_agent_client',
    ],
    demoEmail: 'cliente@rodiview.dev',
    demoName: 'Jordi Puig (Cliente)',
  },
  mecanico: {
    title: 'Mecánico',
    badge: 'Taller Rodi',
    accent: '#f59e0b',
    summary: 'Escanea flancos, valida detecciones de IA pendientes de revisión y registra mediciones en TigerData.',
    permissions: [
      'read:vehicles',
      'create:inspections',
      'review:ai_detections',
      'update:work_orders',
      'invoke:ai_agent_mechanic',
    ],
    demoEmail: 'mecanico@rodiview.dev',
    demoName: 'Marc Vidal (Mecánico Jefe)',
  },
  admin: {
    title: 'Administrador',
    badge: 'Control Global',
    accent: '#ef4444',
    summary: 'Gestiona usuarios y roles Auth0, analítica TimescaleDB Toolkit y auditoría de Agentes IA.',
    permissions: [
      'manage:users',
      'manage:workshops',
      'read:analytics',
      'manage:ai_agents',
      'invoke:ai_agent_admin',
    ],
    demoEmail: 'admin@rodiview.dev',
    demoName: 'Laura Soler (Admin Rodi)',
  },
};

export const DEMO_TIRES: TireHealthItem[] = [
  {
    position: 'front_left',
    label: 'Delantero Izquierdo',
    brand: 'Michelin Pilot Sport 5',
    size: '245/40ZR19 98Y XL',
    dot: '1823',
    innerMm: 1.4,
    centerMm: 2.1,
    outerMm: 2.3,
    minMm: 1.4,
    status: 'critical',
  },
  {
    position: 'front_right',
    label: 'Delantero Derecho',
    brand: 'Michelin Pilot Sport 5',
    size: '245/40ZR19 98Y XL',
    dot: '1823',
    innerMm: 2.4,
    centerMm: 2.6,
    outerMm: 2.5,
    minMm: 2.4,
    status: 'warning',
  },
  {
    position: 'rear_left',
    label: 'Trasero Izquierdo',
    brand: 'Michelin Pilot Sport 5',
    size: '245/40ZR19 98Y XL',
    dot: '1823',
    innerMm: 5.2,
    centerMm: 5.4,
    outerMm: 5.3,
    minMm: 5.2,
    status: 'optimal',
  },
  {
    position: 'rear_right',
    label: 'Trasero Derecho',
    brand: 'Michelin Pilot Sport 5',
    size: '245/40ZR19 98Y XL',
    dot: '1823',
    innerMm: 5.1,
    centerMm: 5.3,
    outerMm: 5.2,
    minMm: 5.1,
    status: 'optimal',
  },
];
