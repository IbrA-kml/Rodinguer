import { Check, ExternalLink, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@/auth/AuthContext';

/**
 * Segell de Solana d'una inspecció aprovada: un xip discret «◎ Verificat a Solana».
 * En clicar-lo, GET /api/inspections/:session/solana/verify recalcula el SHA-256 de l'informe
 * aprovat i el compara amb el memo publicat a la cadena.
 */
interface Verify {
  certified: boolean;
  approved: boolean;
  signature: string | null;
  explorerUrl: string | null;
  network: string;
  certifiedAt: string | null;
  onChainHash: string | null;
  currentHash: string | null;
  match: boolean;
  chainReachable: boolean;
  error: string | null;
}

const short = (s: string | null, n = 8) => (s ? (s.length > n * 2 + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s) : '—');

export function SolanaSeal({ session }: { session: string }) {
  const { user, apiFetch } = useAuth();
  const canCertify = user?.role === 'mecanico' || user?.role === 'admin';
  const [data, setData] = useState<Verify | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popId = useId();

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/inspections/${encodeURIComponent(session)}/solana/verify`);
      setData(r.ok ? ((await r.json()) as Verify) : null);
    } catch {
      setData(null);
    } finally {
      setBusy(false);
    }
  }, [apiFetch, session]);

  useEffect(() => {
    setData(null);
    setError(null);
    setOpen(false);
    void load();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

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

  if (!data || !data.approved) return null;

  const state: 'ok' | 'bad' | 'pending' | 'offline' = !data.certified
    ? 'pending'
    : !data.chainReachable
      ? 'offline'
      : data.match
        ? 'ok'
        : 'bad';
  const label = { ok: 'Verificat a Solana', bad: 'No coincideix', pending: 'Pendent a Solana', offline: 'Solana sense connexió' }[state];
  const status = {
    ok: 'Coincideix ✓',
    bad: 'No coincideix ✗',
    pending: 'Pendent de certificar',
    offline: 'No s’ha pogut consultar la cadena',
  }[state];
  const date = data.certifiedAt ? new Date(data.certifiedAt).toLocaleString('ca-ES') : null;

  return (
    <span className="sol-seal" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className={`sol-pill is-${state}`}
        aria-expanded={open}
        aria-controls={popId}
        onClick={() => {
          setOpen((o) => !o);
          if (!open) void load();
        }}
      >
        <span aria-hidden className="sol-glyph">◎</span>
        {label}
        {state === 'ok' && <Check aria-hidden />}
        {state === 'bad' && <X aria-hidden />}
      </button>
      {open && (
        <div className="sol-pop" id={popId} role="dialog" aria-label="Verificació a Solana">
          <p className={`sol-status is-${state}`}>{status}</p>
          {data.certified && (
            <dl>
              <dt>Hash de l’informe</dt>
              <dd title={data.currentHash ?? ''}>{short(data.currentHash)}</dd>
              <dt>Hash a la cadena</dt>
              <dd title={data.onChainHash ?? ''}>{short(data.onChainHash)}</dd>
              <dt>Signatura ({data.network})</dt>
              <dd title={data.signature ?? ''}>{short(data.signature, 6)}</dd>
              {date && (
                <>
                  <dt>Data</dt>
                  <dd>{date}</dd>
                </>
              )}
            </dl>
          )}
          {!data.certified && <p className="sol-note">Encara no s’ha publicat el hash d’aquest informe.</p>}
          {data.error && <p className="sol-note">{data.error}</p>}
          {data.explorerUrl && (
            <a className="sol-link" href={data.explorerUrl} target="_blank" rel="noreferrer">
              Obre a l’explorador de Solana <ExternalLink aria-hidden />
            </a>
          )}
          {canCertify && (!data.certified || state === 'bad') && (
            <button type="button" className="sol-act" onClick={certify} disabled={busy}>
              {busy ? 'S’està certificant…' : data.certified ? 'Torna a certificar' : 'Certifica'}
            </button>
          )}
          {error && <p className="sol-note sol-err" role="alert">{error}</p>}
        </div>
      )}
    </span>
  );
}
