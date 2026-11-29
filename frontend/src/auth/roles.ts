/**
 * Roles de acceso de RODI VISION.
 *
 * Coinciden con los del servidor de la rama `feat/auth0-tigerdata`
 * (`server/src/auth/roles.ts`): `cliente`, `mecanico` y `admin`.
 * Por ahora el rol solo se muestra y se envía a la API; no limita pantallas.
 */
export type UserRole = 'cliente' | 'mecanico' | 'admin';

export const ROLES: UserRole[] = ['mecanico', 'cliente', 'admin'];

export interface RodiUser {
  sub: string;
  name: string;
  email: string;
  picture?: string;
  role: UserRole;
  roles: UserRole[];
  permissions: string[];
  workshopId: string | null;
  isDemo: boolean;
}

export const ROLE_META: Record<
  UserRole,
  { title: string; summary: string; permissions: string[]; demoName: string; demoEmail: string }
> = {
  mecanico: {
    title: 'Mecànic',
    summary: 'Rep vehicles, fa la inspecció i valida les deteccions de la IA de Rodi.',
    permissions: ['read:vehicles', 'create:inspections', 'review:ai_detections', 'update:work_orders', 'invoke:ai_agent_mechanic'],
    demoName: 'Laura Martín',
    demoEmail: 'mecanico@rodiview.dev',
  },
  cliente: {
    title: 'Client',
    summary: 'Consulta l’estat del cotxe, els danys i l’informe de la inspecció.',
    permissions: ['read:own_vehicles', 'read:own_inspections', 'approve:ai_actions', 'invoke:ai_agent_client'],
    demoName: 'Client de demostració',
    demoEmail: 'cliente@rodiview.dev',
  },
  admin: {
    title: 'Admin',
    summary: 'Gestiona els tallers, els usuaris i l’activitat de totes les inspeccions.',
    permissions: ['manage:users', 'manage:workshops', 'read:analytics', 'manage:ai_agents', 'invoke:ai_agent_admin'],
    demoName: 'Admin Rodi',
    demoEmail: 'admin@rodiview.dev',
  },
};

export function isRole(value: unknown): value is UserRole {
  return value === 'cliente' || value === 'mecanico' || value === 'admin';
}

export function primaryRole(roles: UserRole[]): UserRole {
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('mecanico')) return 'mecanico';
  return 'cliente';
}

export function makeDemoUser(role: UserRole): RodiUser {
  const meta = ROLE_META[role];
  return {
    sub: `demo|rodi-${role}`,
    name: meta.demoName,
    email: meta.demoEmail,
    role,
    roles: [role],
    permissions: meta.permissions,
    workshopId: role === 'cliente' ? null : '11111111-1111-1111-1111-111111111101',
    isDemo: true,
  };
}
