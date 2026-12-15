"use client";

import dynamic from "next/dynamic";

// Defer Sonner's Toaster and ErrorToastDefaults out of the synchronous initial
// bundle of every route; toasts are only rendered on the client after hydration.
const DeferredToasterInner = dynamic(
  () =>
    import("./deferred-toaster-inner").then(
      (module) => module.DeferredToasterInner,
    ),
  { ssr: false },
);

export function DeferredToaster() {
  return <DeferredToasterInner />;
}
