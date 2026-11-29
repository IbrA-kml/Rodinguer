import { AlertTriangle, CheckCircle2, Loader2, ScanSearch } from 'lucide-react';
import type { ReconQuality } from '@/recon/api';
import type { DemoVideoResponse } from '@/ficha/types';

const Q_LABEL: Record<ReconQuality, string> = { bona: 'Qualitat bona', parcial: 'Reconstrucció parcial', dubtosa: 'Reconstrucció dubtosa' };

/** Honest quality verdict of the reconstruction, with the backend notes when it is not "bona". */
export function QualityBadge({ quality, notes }: { quality?: ReconQuality; notes?: string[] }) {
  if (!quality) return null;
  const ok = quality === 'bona';
  return (
    <div className={`lv-quality q-${quality}`} role="status">
      <span className="lv-quality-pill">
        {ok ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
        {Q_LABEL[quality]}
      </span>
      {!ok && (notes ?? []).length > 0 && (
        <ul className="lv-quality-notes">{(notes ?? []).map(n => <li key={n}>{n}</li>)}</ul>
      )}
    </div>
  );
}

/** Parallel damage analysis (same upload): small chip that becomes a link when done. */
export function DamageChip({ damage, href }: { damage: DemoVideoResponse['damage'] | null; href: string }) {
  const st = damage?.status;
  if (!st) return null;
  if (st === 'done') {
    return (
      <a className="lv-chip is-done" href={href}>
        <ScanSearch size={15} aria-hidden="true" /> Danys analitzats <b>Veure →</b>
      </a>
    );
  }
  if (st === 'queued' || st === 'running') {
    return (
      <span className="lv-chip is-busy" role="status">
        <Loader2 size={14} className="spin" aria-hidden="true" />
        {st === 'queued' ? 'Anàlisi de danys en cua' : 'Analitzant danys en paral·lel…'}
      </span>
    );
  }
  return (
    <span className="lv-chip is-off" role="status">
      <AlertTriangle size={14} aria-hidden="true" />
      {st === 'unavailable' ? 'Anàlisi de danys no disponible' : 'Anàlisi de danys amb error'}
    </span>
  );
}
