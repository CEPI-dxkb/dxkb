import { useSyncExternalStore } from "react";

// Apart from `loadOnce` (`load-once.ts`), and not built on it, so a route that
// only preloads a dialog (the collection routes) does not carry this store in
// its first load, and the Workspace route, which needs only this, does not
// carry `loadOnce`.

/** Where a module loaded on demand stands: loaded, or the last load's error. */
export interface LazyModuleLoad<Module> {
  module: Module | null;
  /** Why the last load failed; `undefined` while none has. */
  error: unknown;
  /** A load started after one failed is running: `error` stays until it settles, so a Retry can show it is pending. */
  retrying: boolean;
}

const notLoaded: LazyModuleLoad<never> = {
  module: null,
  error: undefined,
  retrying: false,
};

/**
 * A module loaded on demand, for a component that draws a stand-in until it
 * arrives (FileTable's virtualizer, the Jobs details panel) rather than a
 * Suspense fallback, which React holds for at least 300 ms once shown.
 * `preload()` starts the load, shared as `loadOnce` shares it (every call
 * while it runs or after it succeeded gets the same promise), settles when it
 * does and never rejects; a failed load is recorded and dropped, so the next
 * call tries again, and a later success replaces the error for every component
 * drawn with it; while that next load runs, `retrying` is set beside the
 * error. `useLoad()` reads it; on the server, and in a hydrating
 * client's first render, nothing has loaded, so hydration matches.
 */
export function lazyModule<Module>(load: () => Promise<Module>) {
  let pending: Promise<void> | undefined;
  let state: LazyModuleLoad<Module> = notLoaded;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  // One load runs at a time (`pending`), and after one succeeds `pending` keeps
  // its promise, so nothing loads or settles again: a module once in stays.
  const settle = (next: LazyModuleLoad<Module>) => {
    state = next;
    listeners.forEach((listener) => {
      listener();
    });
  };

  return {
    preload(): Promise<void> {
      if (pending) return pending;
      pending = load().then(
        (module) => {
          settle({ module, error: undefined, retrying: false });
        },
        (error: unknown) => {
          pending = undefined;
          settle({ module: null, error, retrying: false });
        },
      );
      if (state.error !== undefined) settle({ ...state, retrying: true });
      return pending;
    },
    useLoad(): LazyModuleLoad<Module> {
      return useSyncExternalStore(
        subscribe,
        () => state,
        () => notLoaded,
      );
    },
  };
}
