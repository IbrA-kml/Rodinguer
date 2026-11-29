import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/roles.js';
import { authorizeAiAgentTool, AI_AGENT_TOOL_POLICIES } from '../auth/aiAgentGuard.js';
import { pool, withUserContext } from '../db/tigerdata.js';
export const portalRouter = Router();
const createInspectionSchema = z.object({
    vehicleId: z.string().uuid(),
    position: z.enum(['front_left', 'front_right', 'rear_left', 'rear_right', 'spare']),
    innerMm: z.number().min(0).max(15).nullable().optional(),
    centerMm: z.number().min(0).max(15).nullable().optional(),
    outerMm: z.number().min(0).max(15).nullable().optional(),
    treadMethod: z.enum(['not_measured', 'manual_gauge', 'interval_classifier', 'calibrated_geometry']).default('manual_gauge'),
    detectedSize: z.string().optional(),
    detectedBrand: z.string().optional(),
    detectedDot: z.string().optional(),
    sidewallConfidence: z.number().min(0).max(1).optional(),
    requiresReview: z.boolean().default(false),
    reviewReasons: z.array(z.string()).default([]),
});
const updateRoleSchema = z.object({
    role: z.enum(['cliente', 'mecanico', 'admin']),
});
const aiInvokeSchema = z.object({
    toolName: z.string().min(1),
    cibaApproved: z.boolean().default(false),
    vehicleId: z.string().uuid().optional(),
});
function classifyHealth(values) {
    const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (valid.length === 0)
        return 'unknown';
    const minVal = Math.min(...valid);
    if (minVal < 1.6)
        return 'critical';
    if (minVal < 3.0)
        return 'warning';
    return 'optimal';
}
/**
 * GET /api/vehicles
 * Protected by Auth0 + TigerData RLS:
 *   - cliente sees only their own vehicles
 *   - mecanico & admin see workshop vehicles
 */
portalRouter.get('/vehicles', requireAuth, async (req, res) => {
    const user = req.authUser;
    try {
        const vehicles = await withUserContext(user.sub, user.role, async (client) => {
            const { rows } = await client.query(`
        SELECT v.id, v.license_plate, v.make, v.model, v.year, v.odometer_km,
               u.full_name AS owner_name, u.email AS owner_email
        FROM vehicles v
        JOIN users u ON u.id = v.owner_id
        ORDER BY v.created_at DESC
      `);
            return rows;
        });
        res.json({ role: user.role, vehicles });
    }
    catch (err) {
        res.status(503).json({
            error: 'tigerdata_query_failed',
            message: err instanceof Error ? err.message : 'Error consultando TigerData',
        });
    }
});
/**
 * GET /api/inspections/latest/:vehicleId
 * Returns the 4-tire snapshot for the React + Three.js 3D viewer and React Native app.
 */
portalRouter.get('/inspections/latest/:vehicleId', requireAuth, async (req, res) => {
    const user = req.authUser;
    try {
        const data = await withUserContext(user.sub, user.role, async (client) => {
            const { rows: tires } = await client.query(`SELECT * FROM v_vehicle_latest_tire_health WHERE vehicle_id = $1`, [req.params.vehicleId]);
            const { rows: trend } = await client.query(`SELECT * FROM get_vehicle_tire_toolkit_summary($1)`, [req.params.vehicleId]);
            return { tires, trend };
        });
        res.json(data);
    }
    catch (err) {
        res.status(503).json({
            error: 'tigerdata_query_failed',
            message: err instanceof Error ? err.message : 'Error consultando inspecciones',
        });
    }
});
/**
 * POST /api/inspections
 * Mechanic & Admin only: inserts a new tire inspection reading into the TigerData hypertable.
 */
portalRouter.post('/inspections', requireAuth, requireRole('mecanico', 'admin'), async (req, res) => {
    const user = req.authUser;
    const parsed = createInspectionSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'invalid_inspection', details: parsed.error.flatten() });
        return;
    }
    const d = parsed.data;
    const healthStatus = classifyHealth([d.innerMm, d.centerMm, d.outerMm]);
    try {
        const { rows } = await pool.query(`INSERT INTO tire_inspections (
         vehicle_id, position, inner_mm, center_mm, outer_mm, tread_method,
         detected_size, detected_brand, detected_dot, sidewall_confidence,
         requires_review, review_reasons, health_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING inspection_id, inspected_at, position, min_tread_mm, health_status`, [
            d.vehicleId,
            d.position,
            d.innerMm ?? null,
            d.centerMm ?? null,
            d.outerMm ?? null,
            d.treadMethod,
            d.detectedSize ?? null,
            d.detectedBrand ?? null,
            d.detectedDot ?? null,
            d.sidewallConfidence ?? null,
            d.requiresReview,
            d.reviewReasons,
            healthStatus,
        ]);
        res.status(201).json({ recordedBy: user.role, inspection: rows[0] });
    }
    catch (err) {
        res.status(503).json({
            error: 'tigerdata_insert_failed',
            message: err instanceof Error ? err.message : 'Error insertando inspección',
        });
    }
});
/**
 * GET /api/analytics/workshop
 * Admin only: queries TigerData Continuous Aggregates & TimescaleDB Toolkit hyperfunctions.
 */
portalRouter.get('/analytics/workshop', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
        const [daily, authStats, aiTelemetry] = await Promise.all([
            pool.query(`
        SELECT
          bucket::date AS day,
          total_inspections,
          pending_reviews,
          critical_tires,
          warning_tires,
          optimal_tires,
          ROUND(average(tread_stats)::numeric, 2) AS avg_tread_mm,
          ROUND(approx_percentile(0.95, latency_pct)::numeric, 1) AS p95_ai_latency_ms
        FROM daily_workshop_inspections
        ORDER BY day DESC
        LIMIT 14
      `),
            pool.query(`
        SELECT user_role, platform, event_type, SUM(event_count)::int AS total
        FROM hourly_auth_activity
        WHERE bucket >= NOW() - INTERVAL '7 days'
        GROUP BY user_role, platform, event_type
        ORDER BY total DESC
      `),
            pool.query(`
        SELECT acting_role, tool_name, ciba_status, COUNT(*)::int AS calls,
               ROUND(AVG(latency_ms)::numeric, 1) AS avg_latency_ms
        FROM ai_agent_telemetry
        WHERE recorded_at >= NOW() - INTERVAL '7 days'
        GROUP BY acting_role, tool_name, ciba_status
        ORDER BY calls DESC
      `),
        ]);
        res.json({
            dailyInspections: daily.rows,
            authActivity: authStats.rows,
            aiAgentTelemetry: aiTelemetry.rows,
        });
    }
    catch (err) {
        res.status(503).json({
            error: 'tigerdata_analytics_failed',
            message: err instanceof Error ? err.message : 'Error consultando analítica TigerData',
        });
    }
});
/**
 * GET /api/admin/users & PATCH /api/admin/users/:id/role
 * Admin only: manage Rodi View EPS users and roles.
 */
portalRouter.get('/admin/users', requireAuth, requireRole('admin'), async (_req, res) => {
    try {
        const { rows } = await pool.query(`
      SELECT id, auth0_sub, email, full_name, role, workshop_id, is_active, last_login_at
      FROM users
      ORDER BY role, full_name
    `);
        res.json({ users: rows });
    }
    catch (err) {
        res.status(503).json({
            error: 'tigerdata_query_failed',
            message: err instanceof Error ? err.message : 'Error listando usuarios',
        });
    }
});
portalRouter.patch('/admin/users/:id/role', requireAuth, requireRole('admin'), async (req, res) => {
    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'invalid_role', details: parsed.error.flatten() });
        return;
    }
    try {
        const { rows } = await pool.query(`UPDATE users SET role = $1 WHERE id = $2 RETURNING id, email, full_name, role`, [parsed.data.role, req.params.id]);
        if (!rows[0]) {
            res.status(404).json({ error: 'user_not_found' });
            return;
        }
        res.json({ updated: true, user: rows[0] });
    }
    catch (err) {
        res.status(503).json({
            error: 'tigerdata_update_failed',
            message: err instanceof Error ? err.message : 'Error actualizando rol',
        });
    }
});
/**
 * GET /api/ai-agent/tools & POST /api/ai-agent/invoke
 * Auth0 for AI Agents endpoint: enforces scoped tool authorization & CIBA confirmation.
 */
portalRouter.get('/ai-agent/tools', requireAuth, (req, res) => {
    const role = req.authUser.role;
    const tools = Object.entries(AI_AGENT_TOOL_POLICIES).map(([name, policy]) => ({
        name,
        ...policy,
        accessibleForCurrentRole: policy.allowedRoles.includes(role),
    }));
    res.json({ role, tools });
});
portalRouter.post('/ai-agent/invoke', requireAuth, async (req, res) => {
    const user = req.authUser;
    const parsed = aiInvokeSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'invalid_agent_request', details: parsed.error.flatten() });
        return;
    }
    const decision = await authorizeAiAgentTool({
        user,
        toolName: parsed.data.toolName,
        cibaApproved: parsed.data.cibaApproved,
        requestSummary: { vehicleId: parsed.data.vehicleId || null },
    });
    if (!decision.allowed) {
        res.status(decision.cibaStatus === 'pending' ? 202 : 403).json({
            agent: 'rodi-tire-advisor',
            ...decision,
        });
        return;
    }
    res.json({
        agent: 'rodi-tire-advisor',
        executed: true,
        actingRole: user.role,
        cibaStatus: decision.cibaStatus,
        message: `Herramienta '${parsed.data.toolName}' autorizada vía Auth0 for AI Agents y registrada en TigerData.`,
    });
});
