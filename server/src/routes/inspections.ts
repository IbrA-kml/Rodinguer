import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/roles.js';
import { resolveDbUserId } from '../db/ownership.js';
import { sessionForVehicle } from '../ai/bridge.js';
import { pool } from '../db/tigerdata.js';
import { CLUSTER, NoFundsError, explorerUrl, getSigner, memoFor, publishMemo, readMemo, reportHash } from '../solana/certify.js';

/**
 * AI inspection results, written straight to Tiger Data by the AI backend
 * (backend/app/storage/tigerdata.py, table ai_inspection_reports, migration 007).
 * One JSON per inspection session: contract "rodi.inspection/v1".
 *
 * Mecánico / admin see every inspection; a cliente only the ones whose client_email
 * is their Auth0 email (the client section assigns them).
 */
export const inspectionsRouter = Router();

function scope(req: Parameters<typeof requireAuth>[0]): { where: string; params: unknown[] } {
  const user = req.authUser!;
  if (user.role === 'cliente') return { where: 'WHERE lower(client_email) = lower($1)', params: [user.email || '-'] };
  // El taller no ve la inspección de un vehículo registrado que el cliente aún no ha enviado
  // a revisión (p. ej. la que crean sus fotos de ruedas).
  return {
    where: `WHERE NOT EXISTS (
              SELECT 1 FROM vehicles veh
               WHERE (veh.license_plate = ai_inspection_reports.license_plate
                      OR veh.license_plate = upper(ai_inspection_reports.vehicle_label))
                 AND NOT EXISTS (SELECT 1 FROM work_orders o
                                  WHERE o.vehicle_id = veh.id AND o.status NOT IN ('completed', 'cancelled')))`,
    params: [],
  };
}

/** Matrícula como la guarda el portal del cliente: sin espacios, con guion (1234-BCD). */
export function normalizePlate(raw: string): string {
  const compact = raw.toUpperCase().replace(/[\s-]/g, '');
  const modern = compact.match(/^(\d{4})([B-DF-HJ-NP-TV-Z]{3})$/);
  if (modern) return `${modern[1]}-${modern[2]}`;
  const old = compact.match(/^([A-Z]{1,2})(\d{4})([A-Z]{1,2})$/);
  if (old) return `${old[1]}-${old[2]}-${old[3]}`;
  return compact;
}

/**
 * GET /api/inspections/client/reports — informes que el cliente puede ver: SOLO los que
 * el mecánico ha aprobado, de sus vehículos (por matrícula) o asignados a su email.
 * Mecánico/admin: todos los aprobados. Va antes de '/:session' para no confundirse con una sesión.
 */
inspectionsRouter.get('/client/reports', requireAuth, async (req, res) => {
  const user = req.authUser!;
  try {
    const cliente = user.role === 'cliente';
    const ownerId = cliente ? await resolveDbUserId(user) : null;
    const { rows } = await pool.query(
      `SELECT session_id, license_plate, vehicle_label, approved_at, approved_by_name, approved_report
         FROM ai_inspection_reports r
        WHERE r.approved_at IS NOT NULL
          ${cliente ? `AND (lower(r.client_email) = lower($1)
                OR r.license_plate IN (SELECT v.license_plate FROM vehicles v WHERE v.owner_id = $2))` : ''}
        ORDER BY r.approved_at DESC LIMIT 50`,
      cliente ? [user.email || '-', ownerId] : []
    );
    res.json({ reports: rows });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

/**
 * POST /api/inspections/vehicle-session { plate } — la sesión de IA del vehículo registrado
 * con esa matrícula (la misma a la que van las fotos del cliente). 404 si no está registrado.
 */
inspectionsRouter.post('/vehicle-session', requireAuth, requireRole('mecanico', 'admin'), async (req, res) => {
  const plate = typeof req.body?.plate === 'string' ? normalizePlate(req.body.plate) : '';
  if (!plate) {
    res.status(400).json({ error: 'missing_plate' });
    return;
  }
  try {
    const { rows } = await pool.query<{ id: string; license_plate: string }>(
      'SELECT id, license_plate FROM vehicles WHERE license_plate = $1 LIMIT 1',
      [plate],
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'vehicle_not_registered' });
      return;
    }
    res.json({ session: await sessionForVehicle(rows[0].id, rows[0].license_plate), plate: rows[0].license_plate });
  } catch (e) {
    res.status(502).json({ error: 'ai_unavailable', message: (e as Error).message });
  }
});

/** GET /api/inspections — newest first, with the report JSON (limit 50). */
inspectionsRouter.get('/', requireAuth, async (req, res) => {
  const { where, params } = scope(req);
  try {
    const { rows } = await pool.query(
      `SELECT session_id, license_plate, vehicle_label, client_email, created_at, updated_at, schema_version, report, approved_at, approved_by_name
         FROM ai_inspection_reports ${where}
        ORDER BY updated_at DESC
        LIMIT 50`,
      params
    );
    res.json({ inspections: rows });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

/** GET /api/inspections/:session — one report + its AI events (time series). */
inspectionsRouter.get('/:session', requireAuth, async (req, res) => {
  const { where, params } = scope(req);
  const session = String(req.params.session);
  try {
    const cond = `${where || 'WHERE TRUE'} AND session_id = $${params.length + 1}`;
    const { rows } = await pool.query(
      `SELECT session_id, license_plate, vehicle_label, client_email, created_at, updated_at, schema_version, report, approved_at, approved_by_name
         FROM ai_inspection_reports ${cond}`,
      [...params, session]
    );
    if (!rows[0]) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const events = await pool.query(
      `SELECT recorded_at, tire_position, kind, model_version
         FROM ai_result_events WHERE session_id = $1 ORDER BY recorded_at DESC LIMIT 200`,
      [session]
    );
    res.json({ inspection: rows[0], events: events.rows });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

/** GET /api/inspections/solana/signer — the wallet that signs the certificates. */
inspectionsRouter.get('/solana/signer', requireAuth, (_req, res) => {
  res.json({ network: CLUSTER, address: getSigner().publicKey.toBase58() });
});

const approveSchema = z.object({
  /** Lo que el mecánico ha revisado en el panel (ruedas + ficha de daños), tal cual. */
  report: z.object({
    vehicle: z.object({ plate: z.string().max(40), make: z.string().max(80).optional(), model: z.string().max(80).optional() }).passthrough(),
    tires: z.record(z.any()),
    ficha: z.object({ danos: z.array(z.object({ estado: z.string() }).passthrough()) }).passthrough().nullable(),
  }).passthrough(),
  licensePlate: z.string().trim().max(20).optional(),
  clientEmail: z.string().trim().email().optional().or(z.literal('').transform(() => undefined)),
});

/**
 * POST /api/inspections/:session/approve — el OK del mecánico. Sin él no hay informe para
 * el cliente. Rechaza la aprobación si queda algún daño «por verificar».
 */
inspectionsRouter.post('/:session/approve', requireAuth, requireRole('mecanico', 'admin'), async (req, res) => {
  const session = String(req.params.session);
  const parsed = approveSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_payload', details: parsed.error.flatten() });
    return;
  }
  const { report, licensePlate, clientEmail } = parsed.data;
  const pending = (report.ficha?.danos ?? []).filter((d) => d.estado === 'pendiente_verificar').length;
  if (pending) {
    res.status(409).json({ error: 'pending_review', message: `Quedan ${pending} daños por verificar.` });
    return;
  }
  const user = req.authUser!;
  const plate = licensePlate ? normalizePlate(licensePlate) : null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO ai_inspection_reports (session_id, license_plate, vehicle_label, client_email, report,
                                          approved_at, approved_by_sub, approved_by_name, approved_report)
       VALUES ($1, $2, $3, $4, $5, NOW(), $6, $7, $5)
       ON CONFLICT (session_id) DO UPDATE SET
         license_plate = COALESCE(EXCLUDED.license_plate, ai_inspection_reports.license_plate),
         client_email = COALESCE(EXCLUDED.client_email, ai_inspection_reports.client_email),
         approved_at = NOW(), approved_by_sub = EXCLUDED.approved_by_sub,
         approved_by_name = EXCLUDED.approved_by_name, approved_report = EXCLUDED.approved_report
       RETURNING session_id, license_plate, client_email, approved_at, approved_by_name`,
      [session, plate, [report.vehicle.make, report.vehicle.model].filter(Boolean).join(' ') || null,
       clientEmail ?? null, JSON.stringify(report), user.sub, user.name]
    );
    res.json({ approved: rows[0] });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

async function loadReport(req: Parameters<typeof requireAuth>[0], session: string) {
  const { where, params } = scope(req);
  const cond = `${where || 'WHERE TRUE'} AND session_id = $${params.length + 1}`;
  const { rows } = await pool.query(`SELECT report FROM ai_inspection_reports ${cond}`, [...params, session]);
  return (rows[0]?.report as Record<string, unknown> | undefined) ?? null;
}

/**
 * POST /api/inspections/:session/certify — publish the SHA-256 of the inspection JSON on
 * Solana (Memo program) and keep the transaction as its certificate.
 */
inspectionsRouter.post('/:session/certify', requireAuth, requireRole('mecanico', 'admin'), async (req, res) => {
  const session = String(req.params.session);
  try {
    const report = await loadReport(req, session);
    if (!report) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const sha256 = reportHash(report);
    const memo = memoFor(session, sha256);
    const { signature, signer } = await publishMemo(memo);
    await pool.query(
      `INSERT INTO inspection_certificates (session_id, report_sha256, network, tx_signature, signer_pubkey, memo, certified_by_sub)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [session, sha256, CLUSTER, signature, signer, memo, req.authUser!.sub]
    );
    res.json({ session, sha256, network: CLUSTER, signature, signer, memo, explorer: explorerUrl(signature) });
  } catch (e) {
    if (e instanceof NoFundsError) {
      res.status(402).json({ error: 'no_funds', address: e.address, network: CLUSTER, message: e.message });
      return;
    }
    res.status(502).json({ error: 'certify_failed', message: (e as Error).message });
  }
});

/**
 * GET /api/inspections/:session/certificate — latest certificate and its verification:
 * the hash of the report as it is now vs. the hash read back from the Solana memo.
 */
inspectionsRouter.get('/:session/certificate', requireAuth, async (req, res) => {
  const session = String(req.params.session);
  try {
    const report = await loadReport(req, session);
    if (!report) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const { rows } = await pool.query(
      `SELECT certified_at, report_sha256, network, tx_signature, signer_pubkey, memo
         FROM inspection_certificates WHERE session_id = $1 ORDER BY certified_at DESC LIMIT 1`,
      [session]
    );
    const cert = rows[0];
    const current = reportHash(report);
    if (!cert) {
      res.json({ session, certified: false, current_sha256: current });
      return;
    }
    let onChain: string | null = null;
    try {
      onChain = await readMemo(cert.tx_signature);
    } catch {
      onChain = null; // RPC unreachable: say so, do not claim anything
    }
    const expected = memoFor(session, current);
    res.json({
      session,
      certified: true,
      certified_at: cert.certified_at,
      network: cert.network,
      signature: cert.tx_signature,
      signer: cert.signer_pubkey,
      explorer: explorerUrl(cert.tx_signature),
      certified_sha256: cert.report_sha256,
      current_sha256: current,
      on_chain_memo: onChain,
      // valid = the chain holds exactly this report's hash
      status: onChain === null ? 'chain_unreachable' : onChain === expected ? 'valid' : 'modified_since',
    });
  } catch (e) {
    res.status(503).json({ error: 'verify_failed', message: (e as Error).message });
  }
});
