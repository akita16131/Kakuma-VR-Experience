/** Tiny reactive store with a Preact hook (no extra dependency). */
import { useEffect, useState } from 'preact/hooks';

export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  subscribe(cb: (s: T) => void): () => void;
  use(): T;
}

export function createStore<T extends object>(init: T): Store<T> {
  let state = init;
  const subs = new Set<(s: T) => void>();
  const store: Store<T> = {
    get: () => state,
    set(patch) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      subs.forEach((cb) => cb(state));
    },
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    use() {
      const [s, setS] = useState(state);
      useEffect(() => store.subscribe(setS), []);
      return s;
    },
  };
  return store;
}

/** Re-render on every animation frame while `active` (for live gauges), at most ~30 fps. */
export function useFrameTick(active: boolean, fps = 30): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = 0;
    const loop = (ts: number) => {
      if (ts - last >= 1000 / fps) {
        last = ts;
        setN((x) => x + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, fps]);
  return n;
}
