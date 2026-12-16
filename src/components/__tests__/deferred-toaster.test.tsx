import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { act, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

import { DeferredToaster } from "@/components/deferred-toaster";
import { DeferredToasterInner } from "@/components/deferred-toaster-inner";
import { ThemeProvider } from "@/components/theme-provider";
import { stubMatchMedia } from "@/test-helpers/match-media";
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

  it.each([
    ["dxkb-dark", "dark"],
    ["dxkb-light", "light"],
  ])("draws a toast in the %s theme as %s", async (appTheme, sonnerTheme) => {
    localStorage.clear();
    stubMatchMedia();

    try {
      render(
        <ThemeProvider defaultTheme={appTheme}>
          <DeferredToasterInner />
        </ThemeProvider>,
      );

      act(() => {
        toast.success("Themed toast");
      });

      await screen.findByText("Themed toast");
      await waitFor(() => {
        expect(
          document.querySelector("[data-sonner-toaster]"),
        ).toHaveAttribute("data-sonner-theme", sonnerTheme);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps sonner and ErrorToastDefaults out of the static import graph of layout and DeferredToaster", () => {
    const heavy =
      /^sonner$|^@\/components\/(?:error-toast-defaults|deferred-toaster-inner|ui\/sonner)$/;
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
