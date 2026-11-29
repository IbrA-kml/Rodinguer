import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { WorkshopList } from '@/components/panel/WorkshopList';
import { fetchWorkshopRecords } from '@/services/inspections';

function WorkshopPage() {
  const { apiFetch } = useAuth();
  const [params] = useSearchParams();
  const plate = params.get('m');
  const [result, setResult] = useState<Awaited<ReturnType<typeof fetchWorkshopRecords>> | null>(null);

  useEffect(() => {
    let active = true;
    fetchWorkshopRecords(apiFetch)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch(() => {
        if (active) setResult({ records: [], incomplete: true });
      });
    return () => { active = false; };
  }, [apiFetch]);

  return (
    <main className="app workshop-page">
      <div className="workshop-navigation">
        <Link className="btn btn-outline btn-sm" to={plate ? `/?${new URLSearchParams({ m: plate })}` : '/'}>
          <ArrowLeft aria-hidden /> Tornar al panell
        </Link>
      </div>
      <WorkshopList records={result?.records ?? []} loading={!result} incomplete={result?.incomplete ?? false} />
    </main>
  );
}

export default function Workshop() {
  const { user } = useAuth();
  return user?.role === 'cliente' ? <Navigate to="/" replace /> : <WorkshopPage />;
}
