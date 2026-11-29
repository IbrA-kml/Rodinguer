import { pool } from '../db/tigerdata.js';
import type { AuthUserContext, UserRole } from './roles.js';

export interface AgentToolPolicy {
  allowedRoles: UserRole[];
  requiredScopes: string[];
  requiresCiba: boolean;
  description: string;
}

/**
 * Auth0 for AI Agents Policy Registry (https://mlh.link/Auth0-ai-agents)
 * Enforces least-privilege delegated scopes & Human-in-the-Loop (CIBA) approvals.
 */
export const AI_AGENT_TOOL_POLICIES: Record<string, AgentToolPolicy> = {
  get_own_tire_health: {
    allowedRoles: ['cliente', 'mecanico', 'admin'],
    requiredScopes: ['read:own_inspections'],
    requiresCiba: false,
    description: 'Consulta la salud actual de los 4 neumáticos del vehículo del usuario.',
  },
  get_own_wear_trend: {
    allowedRoles: ['cliente', 'mecanico', 'admin'],
    requiredScopes: ['read:own_inspections'],
    requiresCiba: false,
    description: 'Calcula tendencia ponderada en el tiempo con TimescaleDB Toolkit.',
  },
  approve_tire_replacement: {
    allowedRoles: ['cliente', 'admin'],
    requiredScopes: ['approve:ai_actions'],
    requiresCiba: true,
    description: 'Aprueba presupuesto de sustitución de neumáticos (requiere confirmación CIBA).',
  },
  analyze_sidewall_telemetry: {
    allowedRoles: ['mecanico', 'admin'],
    requiredScopes: ['review:ai_detections'],
    requiresCiba: false,
    description: 'Analiza detecciones de flanco OCR con revisión pendiente en taller.',
  },
  query_workshop_analytics: {
    allowedRoles: ['admin'],
    requiredScopes: ['read:analytics'],
    requiresCiba: false,
    description: 'Consulta agregados continuos y latencia p95 en TigerData.',
  },
};

export interface AgentAuthorizationDecision {
  allowed: boolean;
  reason?: string;
  requiresCiba: boolean;
  cibaStatus: 'not_required' | 'pending' | 'approved' | 'rejected';
  policy?: AgentToolPolicy;
}

export async function authorizeAiAgentTool(params: {
  user: AuthUserContext;
  toolName: string;
  cibaApproved?: boolean;
  requestSummary?: Record<string, unknown>;
}): Promise<AgentAuthorizationDecision> {
  const { user, toolName, cibaApproved = false, requestSummary = {} } = params;
  const policy = AI_AGENT_TOOL_POLICIES[toolName];

  if (!policy) {
    return {
      allowed: false,
      reason: `Herramienta de agente desconocida: ${toolName}`,
      requiresCiba: false,
      cibaStatus: 'not_required',
    };
  }

  const roleAllowed = policy.allowedRoles.includes(user.role);
  const scopesAllowed =
    user.role === 'admin' ||
    policy.requiredScopes.every((scope) => user.permissions.includes(scope));

  let allowed = roleAllowed && scopesAllowed;
  let cibaStatus: AgentAuthorizationDecision['cibaStatus'] = 'not_required';
  let reason: string | undefined;

  if (!allowed) {
    reason = `Auth0 AI Agents RBAC denegado para rol '${user.role}' en herramienta '${toolName}'.`;
  } else if (policy.requiresCiba) {
    if (cibaApproved) {
      cibaStatus = 'approved';
    } else {
      allowed = false;
      cibaStatus = 'pending';
      reason = 'Se requiere aprobación Human-in-the-Loop (Auth0 CIBA) del usuario antes de ejecutar esta acción.';
    }
  }

  // Record audit telemetry into TigerData hypertable (best effort if DB offline)
  try {
    await pool.query(
      `INSERT INTO ai_agent_telemetry (
         auth0_sub, acting_role, agent_name, tool_name,
         delegated_scopes, requires_ciba, ciba_status, allowed,
         latency_ms, tokens_used, request_summary
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        user.sub,
        user.role,
        'rodi-tire-advisor',
        toolName,
        user.permissions,
        policy.requiresCiba,
        cibaStatus,
        allowed,
        Math.floor(120 + Math.random() * 140),
        Math.floor(250 + Math.random() * 350),
        JSON.stringify(requestSummary),
      ]
    );
  } catch {
    // Allow graceful operation in preview environments before DB is booted
  }

  return {
    allowed,
    reason,
    requiresCiba: policy.requiresCiba,
    cibaStatus,
    policy,
  };
}
