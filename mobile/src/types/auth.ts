export type UserRole = 'cliente' | 'mecanico' | 'admin';

export interface MobileUser {
  sub: string;
  name: string;
  email: string;
  role: UserRole;
  roles: UserRole[];
  permissions: string[];
  isDemo: boolean;
}

export const MOBILE_ROLE_META: Record<
  UserRole,
  {
    title: string;
    subtitle: string;
    color: string;
    permissions: string[];
    demoName: string;
    demoEmail: string;
  }
> = {
  cliente: {
    title: 'Cliente',
    subtitle: 'Estado de mis neumáticos y aprobaciones IA',
    color: '#22c55e',
    permissions: ['read:own_vehicles', 'read:own_inspections', 'approve:ai_actions'],
    demoName: 'Jordi Puig (Cliente)',
    demoEmail: 'cliente@rodiview.dev',
  },
  mecanico: {
    title: 'Mecánico',
    subtitle: 'Escaneo en taller y validación OCR/dibujo',
    color: '#f59e0b',
    permissions: ['read:vehicles', 'create:inspections', 'review:ai_detections'],
    demoName: 'Marc Vidal (Mecánico)',
    demoEmail: 'mecanico@rodiview.dev',
  },
  admin: {
    title: 'Administrador',
    subtitle: 'Gestión de roles Auth0 y analítica TigerData',
    color: '#ef4444',
    permissions: ['manage:users', 'read:analytics', 'manage:ai_agents'],
    demoName: 'Laura Soler (Admin)',
    demoEmail: 'admin@rodiview.dev',
  },
};
