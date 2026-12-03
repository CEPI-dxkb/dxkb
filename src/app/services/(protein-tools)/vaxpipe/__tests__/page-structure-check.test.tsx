import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import VaxpipePage from "@/app/services/(protein-tools)/vaxpipe/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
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

// The real picker needs a populated workspace; a stand-in that picks fixed
// files drives the page's own check, which reads them through the preview route.
vi.mock("@/components/workspace/workspace-object-selector", () => ({
  WorkspaceObjectSelector: ({
    preset,
    value,
    invalid,
    onSelectedObjectChange,
  }: {
    preset: string;
    value?: string;
    invalid?: boolean;
    onSelectedObjectChange: (
      object: { id: string; name: string; path: string; type: string } | null,
    ) => void;
  }) => (
    <>
      <input
        readOnly
        aria-label={`${preset} selection`}
        aria-invalid={invalid || undefined}
        value={value ?? ""}
      />
      {/* The output folder picker is the same component; only the structure picker gets pick buttons. */}
      {preset === "pdb" &&
        pickableFiles.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => {
              onSelectedObjectChange({
                id: name,
                name,
                path: `/testuser/home/${name}`,
                type: preset,
              });
            }}
          >
            Pick {name}
          </button>
        ))}
      {preset === "pdb" && (
        <button
          type="button"
          onClick={() => {
            onSelectedObjectChange(null);
          }}
        >
          Clear structure
        </button>
      )}
    </>
  ),
}));

const residueNames = ["ALA", "GLY", "SER", "LEU", "VAL"] as const;

function atomLine(chain: string, residueNumber: number, residueName: string) {
  // PDB fixed columns: residue name 18-20, chain 22, residue number 23-26.
  return `ATOM      1  CA  ${residueName} ${chain}${String(residueNumber).padStart(4)}       0.000   0.000   0.000  1.00  0.00           C`;
}

function chainLines(chain: string, length: number): string[] {
  return Array.from({ length }, (_, index) =>
    atomLine(chain, index + 1, residueNames[index % residueNames.length]),
  );
}

function pdb(...chains: string[][]): string {
  return [...chains.flat(), "END"].join("\n");
}

const pdbFiles: Partial<Record<string, string>> = {
  "3ft7.pdb": pdb(chainLines("A", 45), chainLines("B", 45)),
  "model_1.pdb": pdb(chainLines("A", 45), chainLines("B", 45)),
  "trimer.pdb": pdb(
    chainLines("A", 30),
    chainLines("B", 30),
    chainLines("C", 30),
  ),
  "tiny.pdb": pdb(chainLines("A", 4), chainLines("B", 4)),
  "monomer.pdb": pdb(chainLines("A", 45)),
};

// Pickable but not served: the preview route answers 404 for it.
const pickableFiles = [...Object.keys(pdbFiles), "missing.pdb"];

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

const submissions: Record<string, unknown>[] = [];

function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("vp-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=vp-rerun");
}

const rerunJob = {
  structure: "/testuser/home/3ft7.pdb",
  sample: "3ft7",
  output_path: "/testuser/home/out",
  output_file: "vaxpipe-3ft7",
};

const licenceLabel = /RosettaCommons academic licence/i;
const launchLabel = /submit mutations/i;
const nextLabel = /^Next/;
const structureStep = /Structure$/;
const reviewStep = /Review & launch$/;
const selection = () =>
  screen.getByRole("textbox", { name: "pdb selection" });
const pick = (name: string) =>
  screen.getByRole("button", { name: `Pick ${name}` });

async function errorDetails(
  user: ReturnType<typeof userEvent.setup>,
  summary: string,
): Promise<string> {
  expect(await screen.findByText(summary)).toBeVisible();
  await user.click(
    screen.getByRole("button", { name: `Error details: ${summary}` }),
  );
  const dialog = await screen.findByRole("dialog");
  const details = dialog.querySelector('[data-slot="dialog-description"]');
  const text = details?.textContent ?? dialog.textContent;
  await user.keyboard("{Escape}");
  return text;
}

/** A picked structure's default sample name: its file name and the local date and time. */
const derivedSample = /^model_1_\d{8}-\d{6}$/;

const dimerFacts = "2 chains · 45 residues each · 100% identical";
const trimerFacts = "3 chains · 30 residues each · 100% identical";

/** Makes the preview route hold back one file's bytes until `release` is called; other files are served as usual. */
function holdFile(name: string) {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get("*/api/workspace/preview/*", async ({ request }) => {
      if (!decodeURIComponent(request.url).includes(`/${name}`)) {
        return undefined;
      }
      await held;
      return new HttpResponse(pdbFiles[name]);
    }),
  );
  return release;
}

type User = ReturnType<typeof userEvent.setup>;

async function openStep(user: User, name: RegExp) {
  await user.click(await screen.findByRole("button", { name }));
}

/** Walks every step of a rerun with Next, ticks the licence on the last one and returns Submit. */
async function readyToLaunch(user: User) {
  let next = await screen.findByRole("button", { name: nextLabel });
  await waitFor(() => {
    expect(next).toBeEnabled();
  });
  for (;;) {
    await user.click(next);
    const following = screen.queryByRole("button", { name: nextLabel });
    if (!following || following.hasAttribute("disabled")) break;
    next = following;
  }
  await user.click(screen.getByRole("checkbox", { name: licenceLabel }));
  const launch = screen.getByRole("button", { name: launchLabel });
  await waitFor(() => {
    expect(launch).toBeEnabled();
  });
  return launch;
}

describe("Vaxpipe structure check", () => {
  beforeEach(() => {
    stubMatchMedia();
    // jsdom has no layout, so no scrolling: a blocker line scrolls its field into view.
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    submissions.length = 0;
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      http.get("*/api/workspace/preview/*", ({ request }) => {
        const path = decodeURIComponent(
          new URL(request.url).pathname.replace("/api/workspace/preview", ""),
        );
        const text = pdbFiles[path.replace("/testuser/home/", "")];
        return text === undefined
          ? HttpResponse.json(
              { error: "Download URL not found" },
              { status: 404 },
            )
          : new HttpResponse(text);
      }),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/vaxpipe/submissions", async ({ request }) => {
        submissions.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ success: true, job: [{ id: "sub_1" }] });
      }),
    );
  });

  it("shows the facts of a structure that passes and submits it with its derived sample name", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await screen.findByRole("textbox", { name: "Sample name" });

    await user.click(pick("model_1.pdb"));

    expect(
      await screen.findByText("2 chains · 45 residues each · 100% identical"),
    ).toBeVisible();
    expect(selection()).toHaveValue("/testuser/home/model_1.pdb");
    expect(selection()).not.toHaveAttribute("aria-invalid");
    expect(
      screen.getByRole("textbox", { name: "Sample name" }),
    ).toHaveDisplayValue(derivedSample);

    await user.click(await readyToLaunch(user));
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]).toEqual(
      expect.objectContaining({
        structure: "/testuser/home/model_1.pdb",
        sample: expect.stringMatching(derivedSample),
      }),
    );
  });

  it("previews a structure in 3D once it passes the check, holding its place before then and when it is rejected", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await screen.findByRole("textbox", { name: "Sample name" });
    const frame = screen.getByRole("region", { name: "Structure preview" });
    expect(frame).toHaveTextContent("Select a PDB structure to preview it in 3D.");
    expect(screen.queryByTestId("structure-viewer")).toBeNull();

    const release = holdFile("model_1.pdb");
    await user.click(pick("model_1.pdb"));
    expect(await screen.findByText("Checking structure...")).toBeVisible();
    expect(frame).toHaveTextContent("The preview appears once the check passes.");
    expect(screen.queryByTestId("structure-viewer")).toBeNull();

    release();
    const viewer = await screen.findByTestId("structure-viewer");
    expect(viewer).toHaveAttribute(
      "data-url",
      "/api/workspace/view/testuser/home/model_1.pdb",
    );
    // The same frame, not a new one: nothing around it moves.
    expect(screen.getByRole("region", { name: "Structure preview" })).toBe(frame);
    expect(frame).toHaveTextContent("model_1.pdb");

    await user.click(pick("tiny.pdb"));
    await screen.findByText("Unsupported structure");
    expect(screen.queryByTestId("structure-viewer")).toBeNull();
    expect(frame).toHaveTextContent("No preview: this structure was rejected.");
  });

  it("announces the check and its result from one live region that exists before the pick", async () => {
    const user = userEvent.setup();
    const { container } = render(<VaxpipePage />, { wrapper: Providers });
    await screen.findByRole("textbox", { name: "Sample name" });
    const region = container.querySelector('[aria-live="polite"]');
    expect(region).not.toBeNull();
    expect(region).toBeEmptyDOMElement();

    const release = holdFile("model_1.pdb");
    await user.click(pick("model_1.pdb"));
    expect(await screen.findByText("Checking structure...")).toBeVisible();
    expect(region).toContainElement(screen.getByText("Checking structure..."));

    release();
    expect(await screen.findByText(dimerFacts)).toBeVisible();
    expect(region).toContainElement(screen.getByText(dimerFacts));
    expect(container.querySelector('[aria-live="polite"]')).toBe(region);
  });

  it("keeps a sample name the user typed when a structure is picked", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    const sample = await screen.findByRole("textbox", { name: "Sample name" });
    await user.type(sample, "my-antigen");

    await user.click(pick("model_1.pdb"));
    await screen.findByText("2 chains · 45 residues each · 100% identical");

    expect(sample).toHaveValue("my-antigen");
  });

  it("keeps a sample name typed while the structure is still being checked", async () => {
    const release = holdFile("model_1.pdb");
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    const sample = await screen.findByRole("textbox", { name: "Sample name" });

    await user.click(pick("model_1.pdb"));
    expect(await screen.findByText("Checking structure...")).toBeVisible();
    await user.type(sample, "my-antigen");
    release();

    expect(await screen.findByText(dimerFacts)).toBeVisible();
    expect(sample).toHaveValue("my-antigen");
  });

  it("fills the sample name from the next structure after the box was emptied", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    const sample = await screen.findByRole("textbox", { name: "Sample name" });
    await user.type(sample, "typed-then-removed");
    await user.clear(sample);
    expect(sample).toHaveValue("");

    await user.click(pick("model_1.pdb"));

    expect(await screen.findByText(dimerFacts)).toBeVisible();
    expect(sample).toHaveDisplayValue(derivedSample);
  });

  describe("a rerun's structure", () => {
    it("is checked like a pick: the facts show and the saved sample name stays", async () => {
      rerun({ ...rerunJob, sample: "custom" });
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });

      expect(await screen.findByText(dimerFacts)).toBeVisible();
      expect(selection()).toHaveValue("/testuser/home/3ft7.pdb");
      expect(selection()).not.toHaveAttribute("aria-invalid");
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "custom",
      );

      // The restored name is not a typed one: a later pick still names the sample.
      await user.click(pick("model_1.pdb"));
      await waitFor(() => {
        expect(
          screen.getByRole("textbox", { name: "Sample name" }),
        ).toHaveDisplayValue(derivedSample);
      });
    });

    it("is still checked through Strict Mode's extra effect pass", async () => {
      // The rerun is applied from a mount effect, whose Strict Mode cleanup
      // cancels a check started in it; a check that never lands would leave
      // "Checking structure..." up for good. StrictMode is outermost: inside
      // `Providers` the extra pass was not observed to run.
      rerun(rerunJob);
      render(
        <React.StrictMode>
          <Providers>
            <VaxpipePage />
          </Providers>
        </React.StrictMode>,
      );

      expect(await screen.findByText(dimerFacts)).toBeVisible();
      expect(screen.queryByText("Checking structure...")).toBeNull();
      expect(screen.getByRole("button", { name: nextLabel })).toBeEnabled();
    });

    it("is rejected when it no longer passes, so the run cannot be launched with it", async () => {
      rerun({ ...rerunJob, structure: "/testuser/home/monomer.pdb" });
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });

      expect(await errorDetails(user, "Unsupported structure")).toBe(
        "Vaxpipe needs a symmetric homo-oligomer with at least two chains; this file has 1.",
      );
      expect(selection()).toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByText(/chains · .* residues each/)).toBeNull();
      expect(screen.getByRole("button", { name: nextLabel })).toBeDisabled();

      await openStep(user, reviewStep);
      expect(
        screen.getByRole("button", { name: /The structure was rejected/ }),
      ).toBeVisible();
      expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();
      expect(submissions).toHaveLength(0);
    });
  });

  it("rejects a structure with too-short chains, blocks Launch and says why", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await readyToLaunch(user);
    await openStep(user, structureStep);

    await user.click(pick("tiny.pdb"));

    expect(await errorDetails(user, "Unsupported structure")).toBe(
      "Chain A has 4 residues; each chain needs at least 10 residues.",
    );
    expect(selection()).toHaveValue("/testuser/home/tiny.pdb");
    expect(selection()).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(/chains · .* residues each/)).toBeNull();
    await openStep(user, reviewStep);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();
    });
    expect(submissions).toHaveLength(0);
  });

  it("rejects a single-chain structure with the chain count", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await screen.findByRole("textbox", { name: "Sample name" });

    await user.click(pick("monomer.pdb"));

    expect(await errorDetails(user, "Unsupported structure")).toBe(
      "Vaxpipe needs a symmetric homo-oligomer with at least two chains; this file has 1.",
    );
  });

  it("shows why a structure could not be read", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await screen.findByRole("textbox", { name: "Sample name" });
    await user.click(pick("missing.pdb"));

    expect(await errorDetails(user, "Could not read the PDB file")).toBe(
      "Download URL not found",
    );
    expect(selection()).toHaveAttribute("aria-invalid", "true");
  });

  it("keeps Launch disabled while the structure is being checked", async () => {
    rerun(rerunJob);
    // Only the picked file is held back: the rerun's own structure must pass first.
    const release = holdFile("model_1.pdb");
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await readyToLaunch(user);
    await openStep(user, structureStep);

    await user.click(pick("model_1.pdb"));

    expect(await screen.findByText("Checking structure...")).toBeVisible();
    await openStep(user, reviewStep);
    expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();

    release();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: launchLabel })).toBeEnabled();
    });
    expect(screen.getByText("model_1.pdb · 2 chains")).toBeVisible();
  });

  it("clears the facts and the structure when the selector is cleared", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await screen.findByRole("textbox", { name: "Sample name" });
    await user.click(pick("model_1.pdb"));
    await screen.findByText("2 chains · 45 residues each · 100% identical");

    await user.click(screen.getByRole("button", { name: "Clear structure" }));

    expect(
      screen.queryByText("2 chains · 45 residues each · 100% identical"),
    ).toBeNull();
    expect(selection()).toHaveValue("");
    expect(
      await screen.findByText("Select a PDB structure from your workspace"),
    ).toBeVisible();
  });

  describe("a check that is no longer the latest", () => {
    it("drops the facts of a slow structure when the selector is cleared first", async () => {
      const release = holdFile("model_1.pdb");
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await screen.findByRole("textbox", { name: "Sample name" });

      await user.click(pick("model_1.pdb"));
      expect(await screen.findByText("Checking structure...")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Clear structure" }));
      release();
      await settleBackgroundWork();

      expect(screen.queryByText(dimerFacts)).toBeNull();
      expect(screen.queryByText("Checking structure...")).toBeNull();
      expect(selection()).toHaveValue("");
    });

    it("drops the facts of a slow structure when the form is reset first", async () => {
      const release = holdFile("model_1.pdb");
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await screen.findByRole("textbox", { name: "Sample name" });

      await user.click(pick("model_1.pdb"));
      expect(await screen.findByText("Checking structure...")).toBeVisible();
      await openStep(user, reviewStep);
      await user.click(screen.getByRole("button", { name: "Start over" }));
      release();
      await settleBackgroundWork();

      expect(screen.queryByText(dimerFacts)).toBeNull();
      expect(selection()).toHaveValue("");
    });

    it("shows only the facts of the newest pick when an older, slower one answers last", async () => {
      const release = holdFile("model_1.pdb");
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await screen.findByRole("textbox", { name: "Sample name" });

      await user.click(pick("model_1.pdb"));
      await user.click(pick("trimer.pdb"));
      expect(await screen.findByText(trimerFacts)).toBeVisible();
      release();
      await settleBackgroundWork();

      expect(screen.queryByText(dimerFacts)).toBeNull();
      expect(screen.getByText(trimerFacts)).toBeVisible();
      expect(selection()).toHaveValue("/testuser/home/trimer.pdb");
    });

    it("clears the previous structure's facts while the next one is checked", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await screen.findByRole("textbox", { name: "Sample name" });
      await user.click(pick("model_1.pdb"));
      expect(await screen.findByText(dimerFacts)).toBeVisible();

      const release = holdFile("trimer.pdb");
      await user.click(pick("trimer.pdb"));

      expect(await screen.findByText("Checking structure...")).toBeVisible();
      expect(screen.queryByText(dimerFacts)).toBeNull();
      release();
      expect(await screen.findByText(trimerFacts)).toBeVisible();
      expect(screen.queryByText(dimerFacts)).toBeNull();
    });
  });
});
