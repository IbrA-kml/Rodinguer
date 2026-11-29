import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/auth/AuthContext';

/**
 * Certificado en Solana de una inspección guardada en Tiger Data.
 * El servidor publica el SHA-256 del JSON de la inspección con el programa Memo
 * (POST /api/inspections/:session/certify) y lo comprueba contra la cadena
 * (GET /api/inspections/:session/certificate).
 */
type Cert =
  | { certified: false }
  | {
      certified: true;
      status: 'valid' | 'modified_since' | 'chain_unreachable';
      explorer: string;
      network: string;
      certified_at: string;
    };

export function SolanaSeal({ session }: { session: string }) {
  const { user, apiFetch } = useAuth();
  const canCertify = user?.role === 'mecanico' || user?.role === 'admin';
  const [cert, setCert] = useState<Cert | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/inspections/${encodeURIComponent(session)}/certificate`);
      setCert(r.ok ? ((await r.json()) as Cert) : null);
    } catch {
      setCert(null);
    }
  }, [apiFetch, session]);

  useEffect(() => {
    setCert(null);
    setError(null);
    void load();
  }, [load]);

  const certify = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch(`/api/inspections/${encodeURIComponent(session)}/certify`, { method: 'POST' });
      const body = (await r.json().catch(() => ({}))) as { message?: string };
      if (!r.ok) setError(body.message || `No s’ha pogut certificar (HTTP ${r.status}).`);
      await load();
    } catch {
      setError('No hi ha connexió amb l’API.');
    } finally {
      setBusy(false);
    }
  };

  if (!cert) return null;
  const date = cert.certified ? new Date(cert.certified_at).toLocaleString('ca-ES') : '';

  return (
    <>
      {cert.certified && cert.status === 'valid' && (
        <a className="tag-sample tag-solana ok" href={cert.explorer} target="_blank" rel="noreferrer"
           title={`Hash de la inspecció publicat a Solana ${cert.network} el ${date}. Obre la transacció.`}>
          <ShieldCheck aria-hidden /> Certificat a Solana
        </a>
      )}
      {cert.certified && cert.status === 'modified_since' && (
        <a className="tag-sample tag-solana warn" href={cert.explorer} target="_blank" rel="noreferrer"
           title={`La inspecció ha canviat des que es va certificar el ${date}: el hash ja no coincideix.`}>
          Ha canviat després de certificar-la
        </a>
      )}
      {cert.certified && cert.status === 'chain_unreachable' && (
        <span className="tag-sample" title="No s’ha pogut llegir la transacció de Solana per verificar-la.">
          Certificat · Solana sense connexió
        </span>
      )}
      {canCertify && (!cert.certified || cert.status === 'modified_since') && (
        <button type="button" className="tag-sample tag-solana action" onClick={certify} disabled={busy}
                title="Publica el hash de la inspecció a Solana per poder comprovar si s’ha modificat.">
          {busy ? 'S’està certificant…' : cert.certified ? 'Torna a certificar' : 'Certifica a Solana'}
        </button>
      )}
      {error && (
        <span className="tag-solana-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
