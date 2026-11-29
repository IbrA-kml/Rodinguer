import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/roles.js';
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
function scope(req) {
    const user = req.authUser;
    if (user.role === 'cliente')
        return { where: 'WHERE lower(client_email) = lower($1)', params: [user.email || '-'] };
    return { where: '', params: [] };
}
/** GET /api/inspections — newest first, with the report JSON (limit 50). */
inspectionsRouter.get('/', requireAuth, async (req, res) => {
    const { where, params } = scope(req);
    try {
        const { rows } = await pool.query(`SELECT session_id, license_plate, vehicle_label, client_email, created_at, updated_at, schema_version, report
         FROM ai_inspection_reports ${where}
        ORDER BY updated_at DESC
        LIMIT 50`, params);
        res.json({ inspections: rows });
    }
    catch (e) {
        res.status(503).json({ error: 'tigerdata_unavailable', message: e.message });
    }
});
/** GET /api/inspections/:session — one report + its AI events (time series). */
inspectionsRouter.get('/:session', requireAuth, async (req, res) => {
    const { where, params } = scope(req);
    const session = String(req.params.session);
    try {
        const cond = where ? `${where} AND session_id = $2` : 'WHERE session_id = $1';
        const { rows } = await pool.query(`SELECT session_id, license_plate, vehicle_label, client_email, created_at, updated_at, schema_version, report
         FROM ai_inspection_reports ${cond}`, [...params, session]);
        if (!rows[0]) {
            res.status(404).json({ error: 'not_found' });
            return;
        }
        const events = await pool.query(`SELECT recorded_at, tire_position, kind, model_version
         FROM ai_result_events WHERE session_id = $1 ORDER BY recorded_at DESC LIMIT 200`, [session]);
        res.json({ inspection: rows[0], events: events.rows });
    }
    catch (e) {
        res.status(503).json({ error: 'tigerdata_unavailable', message: e.message });
    }
});
/** GET /api/inspections/solana/signer — the wallet that signs the certificates. */
inspectionsRouter.get('/solana/signer', requireAuth, (_req, res) => {
    res.json({ network: CLUSTER, address: getSigner().publicKey.toBase58() });
});
async function loadReport(req, session) {
    const { where, params } = scope(req);
    const cond = where ? `${where} AND session_id = $2` : 'WHERE session_id = $1';
    const { rows } = await pool.query(`SELECT report FROM ai_inspection_reports ${cond}`, [...params, session]);
    return rows[0]?.report ?? null;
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
        await pool.query(`INSERT INTO inspection_certificates (session_id, report_sha256, network, tx_signature, signer_pubkey, memo, certified_by_sub)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`, [session, sha256, CLUSTER, signature, signer, memo, req.authUser.sub]);
        res.json({ session, sha256, network: CLUSTER, signature, signer, memo, explorer: explorerUrl(signature) });
    }
    catch (e) {
        if (e instanceof NoFundsError) {
            res.status(402).json({ error: 'no_funds', address: e.address, network: CLUSTER, message: e.message });
            return;
        }
        res.status(502).json({ error: 'certify_failed', message: e.message });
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
        const { rows } = await pool.query(`SELECT certified_at, report_sha256, network, tx_signature, signer_pubkey, memo
         FROM inspection_certificates WHERE session_id = $1 ORDER BY certified_at DESC LIMIT 1`, [session]);
        const cert = rows[0];
        const current = reportHash(report);
        if (!cert) {
            res.json({ session, certified: false, current_sha256: current });
            return;
        }
        let onChain = null;
        try {
            onChain = await readMemo(cert.tx_signature);
        }
        catch {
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
    }
    catch (e) {
        res.status(503).json({ error: 'verify_failed', message: e.message });
    }
});
