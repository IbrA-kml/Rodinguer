import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/roles.js';
import { resolveDbUserId } from '../db/ownership.js';
import { sessionForVehicle } from '../ai/bridge.js';
import { pool } from '../db/tigerdata.js';
import { CLUSTER, certifyApprovedInspection, explorerUrl, getSigner, lastCertifyError, latestCertificate, memoFor, readMemo, reportHash, verifyInspection } from '../solana/certify.js';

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
  // Una inspecció aprovada ja és una revisió acabada: surt de les llistes del taller
  // (queda a l'historial del vehicle i a l'informe del client).
  return {
    where: `WHERE ai_inspection_reports.approved_at IS NULL AND NOT EXISTS (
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
    res.status(409).json({ error: 'pending_review', message: `Queden ${pending} danys per verificar.` });
    return;
  }
  const user = req.authUser!;
  const plate = licensePlate ? normalizePlate(licensePlate) : null;
  try {
    // no hi ha volta enrere: un informe aprovat ja no es torna a aprovar ni es modifica
    const done = await pool.query('SELECT approved_at FROM ai_inspection_reports WHERE session_id = $1 AND approved_at IS NOT NULL', [session]);
    if (done.rows[0]) {
      res.status(409).json({ error: 'already_approved', message: 'Aquest informe ja s’ha enviat al client i no es pot modificar.' });
      return;
    }
    // el vehicle de la revisió: per la sessió de IA o per la matrícula; el client és el seu propietari
    const veh = await pool.query<{ id: string; email: string }>(
      `SELECT v.id, u.email FROM vehicles v JOIN users u ON u.id = v.owner_id
        WHERE v.id IN (SELECT vehicle_id FROM vehicle_ai_sessions WHERE session_id = $1) OR v.license_plate = $2
        ORDER BY (v.id IN (SELECT vehicle_id FROM vehicle_ai_sessions WHERE session_id = $1)) DESC LIMIT 1`,
      [session, plate]
    );
    const vehicle = veh.rows[0] ?? null;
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
       clientEmail ?? vehicle?.email ?? null, JSON.stringify(report), user.sub, user.name]
    );
    // la revisió queda acabada: l'ordre oberta del vehicle passa a «completed» (surt de les
    // llistes del taller i el client veu «Revisió finalitzada»)
    if (vehicle) {
      const mechanicId = await resolveDbUserId(user);
      await pool.query(
        `UPDATE work_orders
            SET status = 'completed', completed_at = NOW(), mechanic_id = COALESCE(mechanic_id, $2),
                ai_summary = COALESCE(ai_summary, 'Informe d’inspecció enviat al client'), updated_at = NOW()
          WHERE vehicle_id = $1 AND status NOT IN ('completed', 'cancelled')`,
        [vehicle.id, mechanicId]
      );
    }
    // certificat a Solana (devnet) de l'informe aprovat; mai falla l'aprovació
    void certifyApprovedInspection(session, user.sub);
    res.json({ approved: rows[0] });
  } catch (e) {
    res.status(503).json({ error: 'tigerdata_unavailable', message: (e as Error).message });
  }
});

async function loadReport(req: Parameters<typeof requireAuth>[0], session: string) {
  // staff: any session (the shop list hides approved ones, but their certificate is still theirs to see);
  // a client: only reports assigned to their email
  const { where, params } = req.authUser!.role === 'cliente' ? scope(req) : { where: '', params: [] as unknown[] };
  const cond = `${where || 'WHERE TRUE'} AND session_id = $${params.length + 1}`;
  const { rows } = await pool.query(
    `SELECT approved_at, approved_report FROM ai_inspection_reports ${cond}`, [...params, session]);
  return rows[0] as { approved_at: Date | null; approved_report: Record<string, unknown> | null } | undefined;
}

/**
 * POST /api/inspections/:session/certify — publish the SHA-256 of the APPROVED report on
 * Solana (Memo program) and keep the transaction as its certificate.
 */
inspectionsRouter.post('/:session/certify', requireAuth, requireRole('mecanico', 'admin'), async (req, res) => {
  const session = String(req.params.session);
  try {
    const row = await loadReport(req, session);
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (!row.approved_at || !row.approved_report) {
      res.status(409).json({ error: 'not_approved', message: 'Cal aprovar la inspecció abans de certificar-la.' });
      return;
    }
    await certifyApprovedInspection(session, req.authUser!.sub);
    const cert = await latestCertificate(session);
    const sha256 = reportHash(row.approved_report);
    if (!cert || cert.report_sha256 !== sha256) {
      const message = lastCertifyError(session) || 'No s’ha pogut certificar.';
      if (/no té SOL/.test(message)) {
        res.status(402).json({ error: 'no_funds', address: getSigner().publicKey.toBase58(), network: CLUSTER, message });
      } else {
        res.status(502).json({ error: 'certify_failed', message });
      }
      return;
    }
    res.json({ session, sha256, network: cert.network, signature: cert.tx_signature, signer: cert.signer_pubkey,
               memo: cert.memo, explorer: explorerUrl(cert.tx_signature) });
  } catch (e) {
    res.status(502).json({ error: 'certify_failed', message: (e as Error).message });
  }
});

/**
 * GET /api/inspections/:session/solana/verify — recompute the hash of the approved report,
 * read the memo back from the chain and compare.
 */
inspectionsRouter.get('/:session/solana/verify', requireAuth, async (req, res) => {
  const session = String(req.params.session);
  try {
    const row = await loadReport(req, session);
    if (!row || (req.authUser!.role === 'cliente' && !row.approved_at)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.json(await verifyInspection(session));
  } catch (e) {
    res.status(503).json({ error: 'verify_failed', message: (e as Error).message });
  }
});

/**
 * GET /api/inspections/:session/certificate — latest certificate and its verification:
 * the hash of the report as it is now vs. the hash read back from the Solana memo.
 */
inspectionsRouter.get('/:session/certificate', requireAuth, async (req, res) => {
  const session = String(req.params.session);
  try {
    const row = await loadReport(req, session);
    if (!row) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const report = row.approved_report ?? {};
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
