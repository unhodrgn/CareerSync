import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { cached, remember } from './cache';
import { withSignal } from './client';

export type ApiState<T> =
  { status: 'loading'; data: null; error: null } | { status: 'ok'; data: T; error: null } | { status: 'error'; data: null; error: unknown };

export interface ApiResult<T> {
  state: ApiState<T>;
  /** Load again (shows the loading state, or the cached answer while it loads). */
  reload: () => void;
  /** Load again in the background: the current data stays on screen, and a failed refresh keeps it. */
  refresh: () => void;
  /** Replace the loaded data, e.g. with the response of a write. */
  setData: (data: T) => void;
}

export interface ApiOptions {
  /**
   * Shows the last answer for this key at once and loads a fresh one behind it. The key must name everything the answer
   * depends on (e.g. `job:${id}`); the cache is in memory only and emptied when the token changes.
   */
  cacheKey?: string;
}

const LOADING = { status: 'loading', data: null, error: null } as const;

/**
 * Loads `load()` on mount and whenever `deps` change. A request still running when the deps change or the page goes away
 * is aborted, and its answer is dropped. Pages pass the signed-in user's id in `deps` when the answer depends on who asks.
 */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList, options: ApiOptions = {}): ApiResult<T> {
  const [state, setState] = useState<ApiState<T>>(() => {
    const hit = options.cacheKey === undefined ? undefined : cached<T>(options.cacheKey);
    return hit === undefined ? LOADING : { status: 'ok', data: hit, error: null };
  });
  const [round, setRound] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const keyRef = useRef(options.cacheKey);
  keyRef.current = options.cacheKey;
  const generation = useRef(0);
  const signalRef = useRef<AbortSignal | undefined>(undefined);

  useEffect(() => {
    let current = true;
    generation.current += 1;
    const controller = new AbortController();
    signalRef.current = controller.signal;
    const key = keyRef.current;
    const hit = key === undefined ? undefined : cached<T>(key);
    setState(hit === undefined ? LOADING : { status: 'ok', data: hit, error: null });
    withSignal(controller.signal, load).then(
      (data) => {
        if (!current) return;
        if (key !== undefined) remember(key, data);
        setState({ status: 'ok', data, error: null });
      },
      // An error replaces a cached answer too: a job that is gone must not stay on screen
      (error: unknown) => current && setState({ status: 'error', data: null, error }),
    );
    return () => {
      current = false;
      controller.abort();
    };
    // `load` is a new closure every render; `deps` says when it changes meaning
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, round]);

  const reload = useCallback(() => setRound((r) => r + 1), []);
  const refresh = useCallback(() => {
    const mine = generation.current; // dropped if the deps changed or a reload started meanwhile
    const signal = signalRef.current;
    const run = () => loadRef.current();
    (signal ? withSignal(signal, run) : run()).then(
      (data) => {
        if (mine !== generation.current) return;
        if (keyRef.current !== undefined) remember(keyRef.current, data);
        setState({ status: 'ok', data, error: null });
      },
      () => undefined,
    );
  }, []);
  const setData = useCallback((data: T) => {
    if (keyRef.current !== undefined) remember(keyRef.current, data);
    setState({ status: 'ok', data, error: null });
  }, []);
  return { state, reload, refresh, setData };
}

/**
 * True once every request has answered (or failed) for the first time, and from then on: a later reload does not reset it.
 * A page waits for it before drawing parts that late data above them would push down.
 */
export function useSettled(...states: ApiState<unknown>[]): boolean {
  const now = states.every((x) => x.status !== 'loading');
  const [settled, setSettled] = useState(now);
  useEffect(() => {
    if (now) setSettled(true);
  }, [now]);
  return settled || now;
}
