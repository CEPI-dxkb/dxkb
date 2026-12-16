import type { ExternalToast } from "sonner";

/**
 * Keeps `sonner` out of the caller's first load: `DeferredToaster` loads it after
 * hydration, so this resolves to the instance the Toaster listens on. Resolves
 * `false` instead of rejecting when the chunk cannot load, so a missing toast
 * cannot cancel the work around it.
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
