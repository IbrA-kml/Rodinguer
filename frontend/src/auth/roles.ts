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
    title: 'Mecánico',
    summary: 'Recibe vehículos, hace la inspección y valida lo que detecta Rodi AI.',
    permissions: ['read:vehicles', 'create:inspections', 'review:ai_detections', 'update:work_orders', 'invoke:ai_agent_mechanic'],
    demoName: 'Laura Martín',
    demoEmail: 'mecanico@rodiview.dev',
  },
  cliente: {
    title: 'Cliente',
    summary: 'Consulta el estado de su coche, los daños y el informe de la inspección.',
    permissions: ['read:own_vehicles', 'read:own_inspections', 'approve:ai_actions', 'invoke:ai_agent_client'],
    demoName: 'Cliente demo',
    demoEmail: 'cliente@rodiview.dev',
  },
  admin: {
    title: 'Admin',
    summary: 'Gestiona talleres, usuarios y la actividad de todas las inspecciones.',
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
