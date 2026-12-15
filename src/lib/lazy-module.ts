import { useSyncExternalStore } from "react";

// For parts drawn without Suspense, whose failed load the part reports itself: FileTable's
// virtualizer, the Workspace and Jobs details panels, the toolbar menus' popups (Columns, Filters,
// the Type pill; `MenuLoadError`), and the Workspace, collection and Kill dialogs (`LazyDialog`).

/** Where a module loaded on demand stands: loaded, or the last load's error. */
export interface LazyModuleLoad<Module> {
  module: Module | null;
  /** Why the last load failed; `undefined` while none has. */
  error: unknown;
  /** A load started after one failed is running: `error` stays until it settles, so a Retry can show it is pending. */
  retrying: boolean;
}

/** A module loaded on demand (`lazyModule`). */
export interface LazyModule<Module> {
  /** Starts the load, or returns the one running or done; settles when it does and never rejects. */
  preload(): Promise<void>;
  /** Where the load stands, for a component drawn with the module. */
  useLoad(): LazyModuleLoad<Module>;
  /** Runs `listener` whenever the load settles or a retry starts; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
  /** Where the load stands now (`useLazyModuleLoad` reads it). */
  current: () => LazyModuleLoad<Module>;
}

const notLoaded: LazyModuleLoad<never> = {
  module: null,
  error: undefined,
  retrying: false,
};

/**
 * A module loaded on demand, for a component that draws a stand-in, or nothing, until it arrives
 * rather than a Suspense fallback, which React holds for at least 300 ms once shown.
 * `preload()` starts the load, shared (every call while it runs or after it
 * succeeded gets the same promise, so a preload and the part's own load make
 * one request, and a test that mocks the module sees one), settles when it
 * does and never rejects; a failed load is recorded and dropped, so the next
 * call tries again, and a later success replaces the error for every component
 * drawn with it; while that next load runs, `retrying` is set beside the
 * error. `useLoad()` reads it; on the server, and in a hydrating
 * client's first render, nothing has loaded, so hydration matches.
 */
export function lazyModule<Module>(
  load: () => Promise<Module>,
): LazyModule<Module> {
  let pending: Promise<void> | undefined;
  let state: LazyModuleLoad<Module> = notLoaded;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const current = () => state;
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
      return useSyncExternalStore(subscribe, current, () => notLoaded);
    },
    subscribe,
    current,
  };
}

const noSubscribe = () => () => undefined;

/**
 * Where `lazy`'s load stands, as its `useLoad()` reads it, for a component that picks the module
 * at render (the dialog a Workspace control opened); `null` for no module.
 */
export function useLazyModuleLoad<Module>(
  lazy: LazyModule<Module> | null,
): LazyModuleLoad<Module> | null {
  return useSyncExternalStore(
    lazy?.subscribe ?? noSubscribe,
    () => lazy?.current() ?? null,
    () => (lazy ? notLoaded : null),
  );
}
