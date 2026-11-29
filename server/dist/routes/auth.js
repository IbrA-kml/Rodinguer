import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/roles.js';
import { pool } from '../db/tigerdata.js';
export const authRouter = Router();
const syncBodySchema = z.object({
    email: z.string().email().optional(),
    fullName: z.string().min(1).max(160).optional(),
    avatarUrl: z.string().url().optional(),
    platform: z.enum(['web', 'ios', 'android', 'api']).default('web'),
});
/**
 * GET /api/auth/me
 * Returns the authenticated Auth0 profile + resolved role (cliente | mecanico | admin).
 */
authRouter.get('/me', requireAuth, async (req, res) => {
    const user = req.authUser;
    try {
        const { rows } = await pool.query(`SELECT id, auth0_sub, email, full_name, role, workshop_id, last_login_at
       FROM users
       WHERE auth0_sub = $1`, [user.sub]);
        res.json({
            auth0: user,
            dbUser: rows[0] || null,
        });
    }
    catch {
        res.json({
            auth0: user,
            dbUser: null,
            warning: 'TigerData no conectado en local; devolviendo perfil Auth0.',
        });
    }
});
/**
 * POST /api/auth/sync
 * Upserts the Auth0 user into TigerData `users` table and logs a login audit event
 * in the `auth_audit_events` hypertable.
 */
authRouter.post('/sync', requireAuth, async (req, res) => {
    const user = req.authUser;
    const parsed = syncBodySchema.safeParse(req.body || {});
    if (!parsed.success) {
        res.status(400).json({ error: 'invalid_payload', details: parsed.error.flatten() });
        return;
    }
    const email = parsed.data.email || user.email || `${user.sub.replace(/[^a-zA-Z0-9]/g, '')}@rodiview.local`;
    const fullName = parsed.data.fullName || user.name || 'Usuario Rodi';
    const platform = parsed.data.platform;
    try {
        const { rows } = await pool.query(`INSERT INTO users (auth0_sub, email, full_name, avatar_url, role, last_login_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (auth0_sub) DO UPDATE SET
         email = EXCLUDED.email,
         full_name = EXCLUDED.full_name,
         avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url),
         role = EXCLUDED.role,
         last_login_at = NOW()
       RETURNING id, auth0_sub, email, full_name, role, workshop_id, last_login_at`, [user.sub, email, fullName, parsed.data.avatarUrl || null, user.role]);
        const dbUser = rows[0];
        await pool.query(`INSERT INTO auth_audit_events (user_id, auth0_sub, user_role, event_type, platform, scopes, details)
       VALUES ($1, $2, $3, 'login_success', $4, $5, $6)`, [
            dbUser.id,
            user.sub,
            user.role,
            platform,
            user.permissions,
            JSON.stringify({ isDemo: user.isDemo }),
        ]);
        res.json({ synced: true, user: dbUser });
    }
    catch (err) {
        res.status(503).json({
            synced: false,
            error: 'tigerdata_unavailable',
            message: err instanceof Error ? err.message : 'No se pudo conectar a TigerData.',
        });
    }
});
