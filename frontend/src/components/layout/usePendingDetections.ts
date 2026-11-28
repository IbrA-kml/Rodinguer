import { repository } from '@/services/repository';
import { useAsync } from '@/services/useAsync';

/** Número de daños pendientes de revisión humana en todas las inspecciones. */
export function usePendingDetections(): number {
  const { data } = useAsync(() => repository.listInspections(), []);
  return (data ?? []).reduce((n, i) => n + i.damages.filter((d) => d.status === 'pendiente').length, 0);
}
