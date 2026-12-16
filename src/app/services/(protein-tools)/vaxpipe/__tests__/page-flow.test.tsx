import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { toast } from "sonner";

import VaxpipePage from "@/app/services/(protein-tools)/vaxpipe/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";

// Mol* needs WebGL, which jsdom lacks: the preview's viewer is a marker that names the file it was given.
vi.mock(
  "@/components/workspace/file-viewer/viewers/structure-source-viewer",
  () => ({
    StructureSourceViewer: ({ source }: { source: { url: string } }) => (
      <div data-testid="structure-viewer" data-url={source.url} />
    ),
  }),
);

function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={testAuthUser}>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

const rerunJob = {
  structure: "/testuser/home/3ft7.pdb",
  sample: "3ft7",
  output_path: "/testuser/home/out",
  output_file: "vaxpipe-3ft7",
};

function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("vp-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=vp-rerun");
}

/** A valid homodimer (two identical 45-residue chains), what a rerun's saved structure reads as. */
const dimerPdb = ["A", "B"]
  .flatMap((chain) =>
    Array.from(
      { length: 45 },
      (_, index) =>
        `ATOM      1  CA  ALA ${chain}${String(index + 1).padStart(4)}       0.000   0.000   0.000  1.00  0.00           C`,
    ),
  )
  .concat("END")
  .join("\n");

const inspectorTitle = (name: string) =>
  screen.getByRole("heading", { name, level: 2 });

describe("Vaxpipe pipeline", () => {
  beforeEach(() => {
    stubMatchMedia();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      // A rerun's saved structure goes through the structure check.
      http.get("*/api/workspace/preview/*", () => new HttpResponse(dimerPdb)),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
    );
  });

  describe("completion", () => {
    it("completes a step only once its settings are valid and the user has moved on", async () => {
      rerun(rerunJob);
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await waitFor(() => {
        expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
          "3ft7",
        );
      });

      // Valid once the structure check passes, but not yet moved on from.
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /^Next/ })).toBeEnabled();
      });
      expect(screen.getByText("0 of 5 steps complete")).toBeVisible();
      expect(screen.getByText(/not complete yet/)).toBeVisible();

      await user.click(screen.getByRole("button", { name: /^Next/ }));
      expect(screen.getByText("1 of 5 steps complete")).toBeVisible();
    });

    it("holds Next back while the step is not valid", () => {
      render(<VaxpipePage />, { wrapper: Providers });

      expect(screen.getByRole("button", { name: /^Next/ })).toBeDisabled();
      expect(screen.getByText("Finish this step to continue.")).toBeVisible();
    });
  });

  describe("footer action", () => {
    it("steps on with Next, and offers Submit (not Next) only on the last step", async () => {
      rerun(rerunJob);
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      const next = () => screen.getByRole("button", { name: /^Next/ });
      const submit = () =>
        screen.queryByRole("button", { name: /submit mutations/i });
      await waitFor(() => {
        expect(next()).toBeEnabled();
      });

      for (const title of [
        "Sampling lanes",
        "Consensus ranking",
        "Rosetta energy",
      ]) {
        expect(submit()).toBeNull();
        await user.click(next());
        expect(inspectorTitle(title)).toBeVisible();
      }

      expect(submit()).toBeNull();
      await user.click(next());
      expect(inspectorTitle("Output & launch")).toBeVisible();
      expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
      // The licence is still open, so Submit is there but held back.
      expect(submit()).toBeDisabled();
    });
  });

  describe("run summary", () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      "clipboard",
    );

    afterEach(() => {
      if (clipboardDescriptor) {
        Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
      } else {
        Reflect.deleteProperty(navigator, "clipboard");
      }
    });

    async function openSummary() {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await user.click(
        screen.getByRole("button", { name: /Review & launch$/ }),
      );
      return user;
    }

    it("copies the summary and says so", async () => {
      const toastSuccess = vi.spyOn(toast, "success");
      onTestFinished(() => {
        toastSuccess.mockRestore();
      });
      const user = await openSummary();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });

      await user.click(screen.getByRole("button", { name: "Copy" }));

      await waitFor(() => {
        expect(toastSuccess).toHaveBeenCalledWith(
          "Run summary copied to clipboard",
        );
      });
      expect(writeText).toHaveBeenCalledWith(
        expect.stringMatching(/^Vaxpipe run\nStructure: not chosen\n/),
      );
    });

    it("gives the browser's reason when the copy fails", async () => {
      const toastError = vi.spyOn(toast, "error");
      onTestFinished(() => {
        toastError.mockRestore();
      });
      const user = await openSummary();
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
        configurable: true,
      });

      await user.click(screen.getByRole("button", { name: "Copy" }));

      await waitFor(() => {
        expect(toastError).toHaveBeenCalledWith(
          "Could not copy to the clipboard: denied",
        );
      });
    });
  });

  describe("runs list", () => {
    it("links to the user's runs from the header as a real link", () => {
      render(<VaxpipePage />, { wrapper: Providers });

      const link = screen.getByRole("link", { name: "Your runs" });
      expect(link).toHaveAttribute("href", "/services/vaxpipe/runs");
      expect(link).toBeVisible();
    });
  });

  describe("things left", () => {
    beforeEach(() => {
      // jsdom has no layout, so no scrolling either.
      window.HTMLElement.prototype.scrollIntoView = vi.fn();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const attended = () => document.querySelector("[data-attention]");

    it("sends the user to the field a line points at, outlined and focused", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await user.click(
        screen.getByRole("button", { name: /Review & launch$/ }),
      );
      expect(attended()).toBeNull();

      await user.click(
        screen.getByRole("button", { name: /Choose an output folder/ }),
      );
      expect(attended()).toHaveTextContent("Output Folder");
      expect(screen.getByPlaceholderText("Search for folders...")).toHaveFocus();

      await user.click(
        screen.getByRole("button", { name: /Choose a structure/ }),
      );
      expect(inspectorTitle("Input structure")).toBeVisible();
      expect(attended()).toHaveTextContent("PDB structure");
    });

    it("names a bad sample name as such, not as a missing structure, and points at its box", async () => {
      rerun(rerunJob);
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /^Next/ })).toBeEnabled();
      });
      const sample = screen.getByRole("textbox", { name: "Sample name" });
      await user.clear(sample);
      await user.type(sample, "bad name");
      await user.click(
        screen.getByRole("button", { name: /Review & launch$/ }),
      );

      expect(
        screen.queryByRole("button", { name: /Choose a structure/ }),
      ).toBeNull();
      await user.click(
        screen.getByRole("button", { name: /Fix the sample name/ }),
      );

      expect(inspectorTitle("Input structure")).toBeVisible();
      expect(attended()).toHaveTextContent("Sample name");
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveFocus();
    });

    it("takes the outline off again after a moment", () => {
      render(<VaxpipePage />, { wrapper: Providers });
      fireEvent.click(screen.getByRole("button", { name: /Review & launch$/ }));
      vi.useFakeTimers();
      fireEvent.click(
        screen.getByRole("button", { name: /Choose an output folder/ }),
      );
      expect(attended()).not.toBeNull();

      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      expect(attended()).toBeNull();
    });
  });

  describe("stepping with the arrow keys", () => {
    it("moves through the steps with → and ←", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      expect(inspectorTitle("Input structure")).toBeVisible();

      await user.keyboard("{ArrowRight}");
      expect(inspectorTitle("Sampling lanes")).toBeVisible();
      await user.keyboard("{ArrowRight}");
      expect(inspectorTitle("Consensus ranking")).toBeVisible();
      await user.keyboard("{ArrowLeft}");
      expect(inspectorTitle("Sampling lanes")).toBeVisible();
    });

    it("leaves the arrows to a box the user is typing in", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });

      await user.type(
        screen.getByRole("textbox", { name: "Sample name" }),
        "ab{ArrowRight}",
      );

      expect(inspectorTitle("Input structure")).toBeVisible();
    });
  });

  describe("presets", () => {
    it("sets the three numbers, and names a hand-edited run Custom only then", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      const iterations = () =>
        screen.getByRole("textbox", { name: "Iterations per method" });
      const preset = (name: string) =>
        screen.getByRole("button", { name, pressed: true });

      // The reference run is a preset, so there is no Custom pill.
      expect(preset("Reference")).toBeVisible();
      expect(screen.queryByText("Custom")).toBeNull();

      await user.click(screen.getByRole("button", { name: "Scout" }));
      expect(iterations()).toHaveValue("50");
      expect(preset("Scout")).toBeVisible();

      await user.click(
        screen.getByRole("button", { name: "Increase Iterations per method" }),
      );
      expect(iterations()).toHaveValue("51");
      expect(screen.getByText("Custom")).toBeVisible();

      await user.click(screen.getByRole("button", { name: "Deep" }));
      expect(iterations()).toHaveValue("500");
      expect(screen.queryByText("Custom")).toBeNull();
    });
  });

  describe("stepper boxes", () => {
    const iterations = () =>
      screen.getByRole("textbox", { name: "Iterations per method" });

    it.each(["-1", "1.5", "5a"])(
      "flags %s as invalid instead of reading it as another size",
      async (text) => {
        const user = userEvent.setup();
        render(<VaxpipePage />, { wrapper: Providers });

        await user.clear(iterations());
        await user.paste(text);

        expect(iterations()).toHaveValue(text);
        expect(iterations()).toHaveAttribute("aria-invalid", "true");
      },
    );

    it.each([
      ["15", "15"],
      ["015", "015"],
    ])("accepts %s as a size", async (text, shown) => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });

      await user.clear(iterations());
      await user.paste(text);

      expect(iterations()).toHaveValue(shown);
      expect(iterations()).not.toHaveAttribute("aria-invalid");
      await user.tab();
      expect(iterations()).toHaveValue("15");
    });

    it("still flags an emptied box", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });

      await user.clear(iterations());

      expect(iterations()).toHaveValue("");
      expect(iterations()).toHaveAttribute("aria-invalid", "true");
    });
  });

  describe("model count", () => {
    it("is labelled as the reference-mode figure once the control is shared", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      const note = "reference-mode count; fewer with one shared control";

      await user.click(screen.getByRole("button", { name: /Rosetta energy$/ }));
      expect(screen.queryByText(note)).toBeNull();

      await user.click(screen.getByRole("combobox", { name: "Control mode" }));
      await user.click(
        await screen.findByRole("option", {
          name: "One shared control (optimised)",
        }),
      );
      expect(screen.getByText(note)).toBeVisible();

      await user.click(screen.getByRole("combobox", { name: "Control mode" }));
      await user.click(
        await screen.findByRole("option", {
          name: "Control per mutation (reference)",
        }),
      );
      expect(screen.queryByText(note)).toBeNull();
    });
  });

  describe("canvas layout", () => {
    it("shows each multiplier once, inside its card, below the wide breakpoint", () => {
      stubMatchMedia(false);
      render(<VaxpipePage />, { wrapper: Providers });

      expect(
        screen.getAllByRole("textbox", { name: "Iterations per method" }),
      ).toHaveLength(1);
      expect(screen.getByText("iterations per method")).toBeVisible();
      expect(screen.queryByText("iterations")).toBeNull();
    });

    it("puts both layouts in the server HTML, so CSS shows the right one before hydration, and keeps one after", () => {
      stubMatchMedia(true);
      const html = renderToString(
        <Providers>
          <VaxpipePage />
        </Providers>,
      );
      expect(html.match(/aria-label="Iterations per method"/g)).toHaveLength(2);
      expect(html).toContain("hidden xl:block");
      expect(html).toContain("xl:hidden");

      const container = document.createElement("div");
      container.innerHTML = html;
      document.body.append(container);
      let root: ReturnType<typeof hydrateRoot> | undefined;
      act(() => {
        root = hydrateRoot(
          container,
          <Providers>
            <VaxpipePage />
          </Providers>,
        );
      });
      try {
        expect(
          within(container).getAllByRole("textbox", {
            name: "Iterations per method",
          }),
        ).toHaveLength(1);
      } finally {
        // Unmount so a failed assertion leaves no mounted root or detached node behind.
        act(() => {
          root?.unmount();
        });
        container.remove();
      }
    });

    it("shows each multiplier once, on its wire, from the wide breakpoint", () => {
      stubMatchMedia(true);
      render(<VaxpipePage />, { wrapper: Providers });

      expect(
        screen.getAllByRole("textbox", { name: "Iterations per method" }),
      ).toHaveLength(1);
      expect(screen.getByText("iterations")).toBeVisible();
      expect(screen.queryByText("iterations per method")).toBeNull();
    });
  });
});
