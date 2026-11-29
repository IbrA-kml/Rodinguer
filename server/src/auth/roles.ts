import type { NextFunction, Request, Response } from 'express';
import { auth as jwtAuth } from 'express-oauth2-jwt-bearer';
import { config, isAuth0Configured } from '../config.js';

export type UserRole = 'cliente' | 'mecanico' | 'admin';

export interface AuthUserContext {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  roles: UserRole[];
  permissions: string[];
  workshopId: string | null;
  isDemo: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserContext;
    }
  }
}

const VALID_ROLES: UserRole[] = ['cliente', 'mecanico', 'admin'];

const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, string[]> = {
  cliente: [
    'read:own_vehicles',
    'read:own_inspections',
    'read:own_work_orders',
    'approve:ai_actions',
    'invoke:ai_agent_client',
  ],
  mecanico: [
    'read:vehicles',
    'read:inspections',
    'create:inspections',
    'update:inspections',
    'review:ai_detections',
    'update:work_orders',
    'invoke:ai_agent_mechanic',
  ],
  admin: [
    'read:vehicles',
    'read:inspections',
    'create:inspections',
    'update:inspections',
    'review:ai_detections',
    'update:work_orders',
    'read:analytics',
    'manage:users',
    'manage:workshops',
    'manage:ai_agents',
    'invoke:ai_agent_admin',
  ],
};

function normalizeRoles(raw: unknown): UserRole[] {
  if (!Array.isArray(raw)) return ['cliente'];
  const filtered = raw
    .map((r) => String(r).toLowerCase())
    .filter((r): r is UserRole => VALID_ROLES.includes(r as UserRole));
  return filtered.length > 0 ? filtered : ['cliente'];
}

export function resolvePrimaryRole(roles: UserRole[]): UserRole {
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('mecanico')) return 'mecanico';
  return 'cliente';
}

const checkJwtMiddleware = isAuth0Configured()
  ? jwtAuth({
      audience: config.auth0Audience,
      issuerBaseURL: `https://${config.auth0Domain}/`,
      tokenSigningAlg: 'RS256',
    })
  : null;

const DEMO_USERS: Record<UserRole, AuthUserContext> = {
  cliente: {
    sub: 'auth0|rodi-cliente-001',
    email: 'cliente@rodiview.dev',
    name: 'Jordi Puig (Cliente)',
    role: 'cliente',
    roles: ['cliente'],
    permissions: ROLE_DEFAULT_PERMISSIONS.cliente,
    workshopId: null,
    isDemo: true,
  },
  mecanico: {
    sub: 'auth0|rodi-mecanico-001',
    email: 'mecanico@rodiview.dev',
    name: 'Marc Vidal (Mecánico Jefe)',
    role: 'mecanico',
    roles: ['mecanico'],
    permissions: ROLE_DEFAULT_PERMISSIONS.mecanico,
    workshopId: '11111111-1111-1111-1111-111111111101',
    isDemo: true,
  },
  admin: {
    sub: 'auth0|rodi-admin-001',
    email: 'admin@rodiview.dev',
    name: 'Laura Soler (Admin Rodi)',
    role: 'admin',
    roles: ['admin'],
    permissions: ROLE_DEFAULT_PERMISSIONS.admin,
    workshopId: '11111111-1111-1111-1111-111111111101',
    isDemo: true,
  },
};

/**
 * Clientes demo con nombre propio (cabecera `x-demo-user` junto a `x-demo-role: cliente`):
 * cada uno es dueño de su coche en Tiger Data (Àngel: Renault Clio, Jordi: Cupra León).
 */
const DEMO_CLIENTS: Record<string, AuthUserContext> = {
  jordi: {
    ...DEMO_USERS.cliente,
    sub: 'demo|rodi-cliente-jordi',
    email: 'jordi.portabella@rodiview.dev',
    name: 'Jordi Portabella',
  },
  angel: {
    ...DEMO_USERS.cliente,
    sub: 'demo|rodi-cliente-angel',
    email: 'angel.marti@rodiview.dev',
    name: 'Àngel Martí',
  },
};

/**
 * Verifies Auth0 JWT and attaches normalized RBAC context (`req.authUser`).
 * Falls back to demo header ONLY when Auth0 is unconfigured and ALLOW_DEMO_AUTH=true.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const hasAuthHeader = Boolean(req.header('authorization'));
  const demoRoleHeader = String(req.header('x-demo-role') || '').toLowerCase() as UserRole;
  if (!hasAuthHeader && config.allowDemoAuth && VALID_ROLES.includes(demoRoleHeader)) {
    const person = String(req.header('x-demo-user') || '').toLowerCase();
    req.authUser = demoRoleHeader === 'cliente' && DEMO_CLIENTS[person] ? DEMO_CLIENTS[person] : DEMO_USERS[demoRoleHeader];
    next();
    return;
  }

  if (!checkJwtMiddleware) {
    res.status(401).json({
      error: 'auth0_not_configured',
      message:
        'Configura AUTH0_DOMAIN y AUTH0_AUDIENCE en server/.env o envía x-demo-role (cliente|mecanico|admin) con ALLOW_DEMO_AUTH=true.',
    });
    return;
  }

  checkJwtMiddleware(req, res, (err?: unknown) => {
    if (err) {
      res.status(401).json({
        error: 'invalid_token',
        message: 'El token d’Auth0 no és vàlid o ha caducat.',
      });
      return;
    }

    const payload = (req as Request & { auth?: { payload?: Record<string, unknown> } }).auth?.payload || {};
    const ns = config.auth0ClaimNamespace;
    const roles = normalizeRoles(payload[`${ns}/roles`]);
    const primaryRole = resolvePrimaryRole(roles);
    const tokenPermissions = Array.isArray(payload.permissions)
      ? payload.permissions.map(String)
      : Array.isArray(payload[`${ns}/permissions`])
      ? (payload[`${ns}/permissions`] as unknown[]).map(String)
      : ROLE_DEFAULT_PERMISSIONS[primaryRole];

    req.authUser = {
      sub: String(payload.sub || ''),
      email: String(payload.email || payload[`${ns}/email`] || ''),
      name: String(payload.name || payload.nickname || 'Usuario Rodi'),
      role: primaryRole,
      roles,
      permissions: tokenPermissions,
      workshopId: payload[`${ns}/workshop_id`] ? String(payload[`${ns}/workshop_id`]) : null,
      isDemo: false,
    };

    next();
  });
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        error: 'forbidden_role',
        message: `Acceso restringido. Rol actual: ${user.role}. Se requiere uno de: ${allowedRoles.join(', ')}.`,
      });
      return;
    }
    next();
  };
}

export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    if (!user.permissions.includes(permission) && user.role !== 'admin') {
      res.status(403).json({
        error: 'missing_permission',
        requiredPermission: permission,
      });
      return;
    }
    next();
  };
}
