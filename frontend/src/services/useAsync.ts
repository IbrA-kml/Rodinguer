import { useEffect, useState, type DependencyList } from 'react';
import { repository } from './repository';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | undefined;
}

interface Internal<T> extends AsyncState<T> {
  key: string;
}

/**
 * Carga datos del repositorio y se refresca solo cuando cambian.
 * - Al cambiar `deps` (p. ej. otro id) descarta los datos anteriores.
 * - Al refrescarse por un cambio del repositorio mantiene los datos visibles,
 *   para no parpadear.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const key = JSON.stringify(deps);
  const [state, setState] = useState<Internal<T>>({ key, data: undefined, loading: true, error: undefined });
  const [version, setVersion] = useState(0);

  useEffect(() => repository.subscribe(() => setVersion((v) => v + 1)), []);

  useEffect(() => {
    let alive = true;
    fn().then(
      (data) => alive && setState({ key, data, loading: false, error: undefined }),
      (error: Error) => alive && setState({ key, data: undefined, loading: false, error }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  if (state.key !== key) return { data: undefined, loading: true, error: undefined };
  return state;
}
