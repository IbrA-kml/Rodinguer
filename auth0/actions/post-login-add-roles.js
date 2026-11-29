/**
 * Auth0 Post-Login Action: Inject Rodi View EPS Roles & Permissions
 *
 * Deploy in Auth0 Dashboard -> Actions -> Flows -> Login -> Custom Action.
 * Resources:
 *   - https://mlh.link/Auth0-developerhub
 *   - https://mlh.link/Auth0-ai-agents
 *
 * Roles supported:
 *   - cliente  (default role if user has no role assigned yet)
 *   - mecanico (workshop technician with tire inspection & AI review permissions)
 *   - admin    (full fleet, workshop, user, and AI agent governance)
 */

const NAMESPACE = 'https://rodi-view-eps.app';

const DEFAULT_ROLE_PERMISSIONS = {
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

/**
 * @param {Event} event - Details about the user and the context in which they are logging in.
 * @param {PostLoginAPI} api - Interface whose methods can be used to change the behavior of the login.
 */
exports.onExecutePostLogin = async (event, api) => {
  const assignedRoles =
    event.authorization && Array.isArray(event.authorization.roles) && event.authorization.roles.length > 0
      ? event.authorization.roles.map((r) => String(r).toLowerCase())
      : ['cliente'];

  // Determine highest privilege primary role
  let primaryRole = 'cliente';
  if (assignedRoles.includes('admin')) {
    primaryRole = 'admin';
  } else if (assignedRoles.includes('mecanico')) {
    primaryRole = 'mecanico';
  }

  // Merge Auth0 RBAC permissions with role defaults
  const rolePermissions = DEFAULT_ROLE_PERMISSIONS[primaryRole] || DEFAULT_ROLE_PERMISSIONS.cliente;
  const workshopId = event.user.app_metadata?.workshop_id || null;

  // Attach to ID Token (used by React Web & React Native Mobile UI)
  api.idToken.setCustomClaim(`${NAMESPACE}/roles`, assignedRoles);
  api.idToken.setCustomClaim(`${NAMESPACE}/primary_role`, primaryRole);
  api.idToken.setCustomClaim(`${NAMESPACE}/permissions`, rolePermissions);
  if (workshopId) {
    api.idToken.setCustomClaim(`${NAMESPACE}/workshop_id`, workshopId);
  }

  // Attach to Access Token (verified by API Server & Auth0 for AI Agents)
  api.accessToken.setCustomClaim(`${NAMESPACE}/roles`, assignedRoles);
  api.accessToken.setCustomClaim(`${NAMESPACE}/primary_role`, primaryRole);
  api.accessToken.setCustomClaim(`${NAMESPACE}/permissions`, rolePermissions);
  if (workshopId) {
    api.accessToken.setCustomClaim(`${NAMESPACE}/workshop_id`, workshopId);
  }
};
