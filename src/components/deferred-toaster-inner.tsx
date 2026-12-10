"use client";

import { Toaster } from "sonner";
import { ErrorToastDefaults } from "@/components/error-toast-defaults";

export function DeferredToasterInner() {
  return (
    <>
      <Toaster
        richColors
        position="top-right"
        offset={{ top: "4.5rem" }}
        duration={3000}
        // A "\n" in a description is a line break, not a space.
        toastOptions={{ classNames: { description: "whitespace-pre-line" } }}
      />
      <ErrorToastDefaults />
    </>
  );
}
