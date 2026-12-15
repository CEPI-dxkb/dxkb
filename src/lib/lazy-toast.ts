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
 * `void` it where the caller does not wait. It rejects only when the `sonner`
 * chunk cannot load. Code that already imports `sonner` statically for other
 * reasons keeps using `toast` directly.
 */
export async function showToast(
  kind: "success" | "error",
  message: string,
  options?: ExternalToast,
): Promise<void> {
  const { toast } = await import("sonner");
  if (options === undefined) {
    toast[kind](message);
  } else {
    toast[kind](message, options);
  }
}
