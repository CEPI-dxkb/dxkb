import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { act, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

import { DeferredToaster } from "@/components/deferred-toaster";
import { valueImportsMatching } from "@/test-helpers/static-imports";

const srcDir = resolve(__dirname, "../..");

describe("DeferredToaster", () => {
  afterEach(() => {
    act(() => {
      toast.dismiss();
    });
  });

  it("lazily mounts Toaster and ErrorToastDefaults on the client", async () => {
    const { container } = render(<DeferredToaster />);

    await waitFor(() => {
      expect(
        container.querySelector('section[aria-label*="Notifications"]'),
      ).toBeInTheDocument();
    });

    act(() => {
      toast.error("Deferred upload failed");
    });

    expect(
      await screen.findByText("Deferred upload failed"),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Close toast" }),
    ).toBeInTheDocument();
  });

  it("keeps sonner and ErrorToastDefaults out of the static import graph of layout and DeferredToaster", () => {
    const heavy =
      /^sonner$|^@\/components\/(?:error-toast-defaults|deferred-toaster-inner)$/;
    const targets = [
      "app/layout.tsx",
      "components/deferred-toaster.tsx",
    ];

    const offenders = targets.flatMap((file) => {
      const path = resolve(srcDir, file);
      return valueImportsMatching(
        readFileSync(path, "utf8"),
        dirname(path),
        heavy,
      ).map((specifier) => `${file}: ${specifier}`);
    });

    expect(offenders).toEqual([]);
  });
});
