/**
 * Roles de acceso de RODI VISION.
 *
 * Coinciden con los del servidor de la rama `feat/auth0-tigerdata`
 * (`server/src/auth/roles.ts`): `cliente`, `mecanico` y `admin`.
 * Por ahora el rol solo se muestra y se envía a la API; no limita pantallas.
 */
export type UserRole = 'cliente' | 'mecanico' | 'admin';

export const ROLES: UserRole[] = ['mecanico', 'cliente', 'admin'];

/** Clientes de demostración con nombre propio (coinciden con DEMO_CLIENTS del servidor). */
export type DemoPerson = 'jordi' | 'angel';

export const DEMO_PEOPLE: Record<DemoPerson, { name: string; email: string; car: string }> = {
  jordi: { name: 'Jordi Portabella', email: 'jordi.portabella@rodiview.dev', car: 'Cupra León' },
  angel: { name: 'Àngel Martí', email: 'angel.marti@rodiview.dev', car: 'Renault Clio' },
};

export function isDemoPerson(value: unknown): value is DemoPerson {
  return value === 'jordi' || value === 'angel';
}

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
  demoPerson?: DemoPerson;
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

export function makeDemoUser(role: UserRole, person?: DemoPerson): RodiUser {
  const meta = ROLE_META[role];
  const who = role === 'cliente' && person ? DEMO_PEOPLE[person] : null;
  return {
    sub: who ? `demo|rodi-cliente-${person}` : `demo|rodi-${role}`,
    name: who ? who.name : meta.demoName,
    email: who ? who.email : meta.demoEmail,
    role,
    roles: [role],
    permissions: meta.permissions,
    workshopId: role === 'cliente' ? null : '11111111-1111-1111-1111-111111111101',
    isDemo: true,
    ...(who ? { demoPerson: person } : {}),
  };
}
