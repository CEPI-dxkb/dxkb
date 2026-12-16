import type { ExternalToast } from "sonner";

/**
 * Shows a toast without a static `sonner` import, so `sonner` stays out of the
 * first load of the page that calls it (the root layout's `DeferredToaster`
 * already loads it after hydration, so the import resolves to the same module
 * instance the Toaster listens on). The `import()` lives in this module-level
 * function, not in a component or hook body, so React Compiler still compiles
 * the callers (a dynamic `import()` makes it skip the whole function).
 *
 * Await it where the toast must show before the next step (a hard navigation);
 * `void` it where the caller does not wait. It never rejects: it resolves
 * `true` once the toast is shown and `false` when the `sonner` chunk cannot
 * load, so a notification that fails to appear cannot cancel the work around
 * it (a completed sign-in, a sent message). A caller whose toast is the only
 * place a failure is reported reads the result and falls back to an inline
 * message (`SuLoginDialog`). Code that already imports `sonner` statically for
 * other reasons keeps using `toast` directly.
 */
export async function showToast(
  kind: "success" | "error",
  message: string,
  options?: ExternalToast,
): Promise<boolean> {
  let toast: typeof import("sonner").toast;
  try {
    ({ toast } = await import("sonner"));
  } catch {
    return false;
  }
  if (options === undefined) {
    toast[kind](message);
  } else {
    toast[kind](message, options);
  }
  return true;
}
