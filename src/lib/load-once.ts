/**
 * `load` (a dynamic `import()`), shared: every call gets the same promise, so a preload and the
 * render's own load make one request. The bundler dedupes the request anyway; one promise per
 * module also means a test that mocks the module sees a single request (vitest can load the real
 * one when two first requests race). A load that fails is dropped, so the next call tries again.
 */
export function loadOnce<Loaded>(
  load: () => Promise<Loaded>,
): () => Promise<Loaded> {
  let pending: Promise<Loaded> | undefined;
  return () => {
    pending ??= load().catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}
