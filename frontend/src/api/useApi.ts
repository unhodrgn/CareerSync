import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export type ApiState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ok'; data: T; error: null }
  | { status: 'error'; data: null; error: unknown };

export interface ApiResult<T> {
  state: ApiState<T>;
  /** Load again (shows the loading state). */
  reload: () => void;
  /** Load again in the background: the current data stays on screen, and a failed refresh keeps it. */
  refresh: () => void;
  /** Replace the loaded data, e.g. with the response of a write. */
  setData: (data: T) => void;
}

const LOADING = { status: 'loading', data: null, error: null } as const;

/**
 * Loads `load()` on mount and whenever `deps` change. A response that arrives after unmount or after the deps
 * changed is dropped. Pages pass the signed-in user's id in `deps` when the answer depends on who asks.
 */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList): ApiResult<T> {
  const [state, setState] = useState<ApiState<T>>(LOADING);
  const [round, setRound] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const generation = useRef(0);

  useEffect(() => {
    let current = true;
    generation.current += 1;
    setState(LOADING);
    load().then(
      (data) => current && setState({ status: 'ok', data, error: null }),
      (error: unknown) => current && setState({ status: 'error', data: null, error }),
    );
    return () => {
      current = false;
    };
    // `load` is a new closure every render; `deps` says when it changes meaning
  }, [...deps, round]);

  const reload = useCallback(() => setRound((r) => r + 1), []);
  const refresh = useCallback(() => {
    const mine = generation.current; // dropped if the deps changed or a reload started meanwhile
    loadRef.current().then(
      (data) => mine === generation.current && setState({ status: 'ok', data, error: null }),
      () => undefined,
    );
  }, []);
  const setData = useCallback((data: T) => setState({ status: 'ok', data, error: null }), []);
  return { state, reload, refresh, setData };
}
