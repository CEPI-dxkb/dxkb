import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { useRef, useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionPanelShell } from "@/components/shared/grid/action-panel-shell";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import {
  aliasPath,
  valueImportsMatching,
} from "@/test-helpers/static-imports";
import type { JobListItem } from "@/types/workspace";

type LazyJobsParts = typeof import("../lazy-jobs-parts");

interface Gate {
  promise: Promise<void>;
  open: () => void;
  fail: (error: Error) => void;
  reset: () => void;
}

function createGate(): Gate {
  const gate: Gate = {
    promise: Promise.resolve(),
    open: () => undefined,
    fail: () => undefined,
    reset: () => {
      gate.promise = new Promise<void>((resolveGate, rejectGate) => {
        gate.open = resolveGate;
        gate.fail = rejectGate;
      });
    },
  };
  return gate;
}

// Each part's module resolves only once its gate opens (or fails, as a chunk
// that cannot load does). Each test starts with a fresh module registry, fresh
// mocks and closed gates.
const panelGate = createGate();
const killGate = createGate();
const loads = { panel: 0, kill: 0 };
let lazy: LazyJobsParts;

beforeEach(async () => {
  panelGate.reset();
  killGate.reset();
  loads.panel = 0;
  loads.kill = 0;
  vi.resetModules();
  vi.doMock("../jobs-detail-panel", async (importOriginal) => {
    loads.panel += 1;
    await panelGate.promise;
    return importOriginal();
  });
  vi.doMock("../kill-jobs-dialog", async (importOriginal) => {
    loads.kill += 1;
    await killGate.promise;
    return importOriginal();
  });
  lazy = await import("../lazy-jobs-parts");
});

const job: JobListItem = {
  id: "9000001",
  app: "GenomeAssembly2",
  status: "running",
  submit_time: "2026-10-19T09:55:00Z",
  owner: "test-user",
  parameters: { output_file: "my assembly" },
};

// A dynamic import resolves through vitest's main process, which a full
// `pnpm test` run keeps busy: the first one can take longer than the default
// one-second wait.
const importWait = { timeout: 5_000 };

function renderPanel() {
  const { LazyJobDetailsPanel } = lazy;
  return render(<LazyJobDetailsPanel job={job} />, {
    wrapper: createQueryClientWrapper(),
  });
}

describe("LazyJobDetailsPanel", () => {
  it("starts loading the panel when it mounts (the first selection) and holds the band's place until it arrives", async () => {
    renderPanel();

    await waitFor(
      () => {
        expect(loads.panel).toBe(1);
      },
      importWait,
    );
    const placeholder = screen.getByTestId("panel-band-placeholder");
    expect(placeholder).toHaveTextContent("Loading job details");
    expect(screen.queryByTestId("panel-band")).toBeNull();

    await act(async () => {
      panelGate.open();
      await lazy.preloadJobDetailsPanel();
    });

    expect(screen.getByTestId("panel-band")).toHaveTextContent("my assembly");
    expect(screen.getByRole("heading", { name: "my assembly" })).toBeVisible();
    expect(screen.queryByTestId("panel-band-placeholder")).toBeNull();
  });

  it("draws the panel from its first render once it has loaded", async () => {
    await act(async () => {
      panelGate.open();
      await lazy.preloadJobDetailsPanel();
    });

    renderPanel();

    expect(screen.getByTestId("panel-band")).toHaveTextContent("my assembly");
  });

  it("shows why the panel did not load, and Retry loads it", async () => {
    renderPanel();
    await act(async () => {
      panelGate.fail(new Error("Failed to load chunk 123"));
      await lazy.preloadJobDetailsPanel();
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Job details could not be loaded");
    // The import's own message: vitest rejects a failed mock factory's import with this one.
    expect(alert).toHaveTextContent("There was an error when mocking a module");

    panelGate.reset();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    // While the retry's import runs, the reason stays and the button says it is retrying.
    await waitFor(
      () => {
        expect(loads.panel).toBe(2);
      },
      importWait,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Job details could not be loaded",
    );
    const retrying = screen.getByRole("button", { name: "Retrying…" });
    expect(retrying).toBeDisabled();
    expect(retrying).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      panelGate.open();
      await lazy.preloadJobDetailsPanel();
    });

    expect(screen.getByTestId("panel-band")).toHaveTextContent("my assembly");
    expect(loads.panel).toBe(2);
  });
});

describe("LazyJobDetailsPanel in the details panel", () => {
  stubResizableGeometry(800);

  /** The Jobs page's shell around the lazy panel, opened from its toggle. */
  function JobsPanelHarness() {
    const { LazyJobDetailsPanel } = lazy;
    const [open, setOpen] = useState(false);
    return (
      <ActionPanelShell
        open={open}
        onOpenChange={setOpen}
        panel={<LazyJobDetailsPanel job={job} />}
        emptyPanel={null}
        panelHasContent
        panelBounds={{ defaultSize: "30%", minSize: 190, maxSize: 680 }}
        panelSize={{ onCommit: () => undefined }}
        panelId="jobs-details"
      >
        <p>table</p>
      </ActionPanelShell>
    );
  }

  it("moves focus to the band's heading once a cold chunk lands after the toggle opened the panel", async () => {
    render(<JobsPanelHarness />, { wrapper: createQueryClientWrapper() });
    await userEvent.click(
      screen.getByRole("button", { name: "Show details panel" }),
    );
    expect(screen.getByTestId("panel-band-placeholder")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toHaveFocus();

    await act(async () => {
      panelGate.open();
      await lazy.preloadJobDetailsPanel();
    });

    expect(screen.getByRole("heading", { name: "my assembly" })).toHaveFocus();
  });
});

/** An owner that mounts the Kill dialog on its first open, as the Jobs browser does. */
function KillHarness() {
  const { LazyKillJobsDialog, preloadKillJobsDialog } = lazy;
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const tileRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={tileRef}
        type="button"
        onClick={() => {
          void preloadKillJobsDialog();
          setOpened(true);
          setOpen(true);
        }}
      >
        Kill
      </button>
      {opened && (
        <LazyKillJobsDialog
          jobs={[job]}
          open={open}
          onOpenChange={setOpen}
          onConfirm={vi.fn()}
          finalFocus={tileRef}
        />
      )}
    </>
  );
}

describe("LazyKillJobsDialog", () => {
  it("loads nothing until Kill is pressed, then opens with focus inside, and Escape hands focus back to the tile", async () => {
    const user = userEvent.setup();
    render(<KillHarness />);
    expect(loads.kill).toBe(0);

    const kill = screen.getByRole("button", { name: "Kill" });
    await user.click(kill);
    await waitFor(
      () => {
        expect(loads.kill).toBe(1);
      },
      importWait,
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await act(async () => {
      killGate.open();
      await Promise.resolve();
    });
    const dialog = await screen.findByRole(
      "alertdialog",
      { name: "Kill this job?" },
      importWait,
    );
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    });

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(kill).toHaveFocus();
  });

  it("says why the dialog did not load without taking its owner down, and Retry loads it", async () => {
    const user = userEvent.setup();
    render(<KillHarness />);
    const kill = screen.getByRole("button", { name: "Kill" });
    await user.click(kill);
    await waitFor(
      () => {
        expect(loads.kill).toBe(1);
      },
      importWait,
    );
    await act(async () => {
      killGate.fail(new Error("Failed to load chunk 456"));
      await lazy.preloadKillJobsDialog();
    });

    const failed = await screen.findByRole("alertdialog", {
      name: "Kill could not be opened",
    });
    // The import's own message: vitest rejects a failed mock factory's import with this one.
    expect(failed).toHaveTextContent("There was an error when mocking a module");
    expect(failed).toHaveTextContent("Nothing was killed.");
    // The owner is still drawn: the failure did not reach an error boundary.
    expect(kill).toBeInTheDocument();

    killGate.reset();
    await user.click(within(failed).getByRole("button", { name: "Retry" }));
    await waitFor(
      () => {
        expect(loads.kill).toBe(2);
      },
      importWait,
    );
    expect(
      within(failed).getByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    await act(async () => {
      killGate.open();
      await lazy.preloadKillJobsDialog();
    });

    expect(
      await screen.findByRole("alertdialog", { name: "Kill this job?" }, importWait),
    ).toBeInTheDocument();
    expect(loads.kill).toBe(2);
  });

  it("loads the dialog again on the next open after a failed load was dismissed", async () => {
    const user = userEvent.setup();
    render(<KillHarness />);
    await user.click(screen.getByRole("button", { name: "Kill" }));
    await act(async () => {
      killGate.fail(new Error("Failed to load chunk 456"));
      await lazy.preloadKillJobsDialog();
    });
    const failed = await screen.findByRole("alertdialog", {
      name: "Kill could not be opened",
    });
    await user.click(within(failed).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    killGate.reset();
    await user.click(screen.getByRole("button", { name: "Kill" }));
    await waitFor(
      () => {
        expect(loads.kill).toBe(2);
      },
      importWait,
    );
    await act(async () => {
      killGate.open();
      await lazy.preloadKillJobsDialog();
    });
    expect(
      await screen.findByRole("alertdialog", { name: "Kill this job?" }, importWait),
    ).toBeInTheDocument();
  });

  it("starts the dialog's chunk on preload, before any open", async () => {
    void lazy.preloadKillJobsDialog();

    await waitFor(
      () => {
        expect(loads.kill).toBe(1);
      },
      importWait,
    );
  });
});

describe("JobsBrowser's first-load imports", () => {
  const jobsDir = resolve(__dirname, "..");
  const srcDir = resolve(jobsDir, "../..");
  const lazyParts =
    /^(?:@\/components\/jobs\/(?:jobs-detail-panel|kill-jobs-dialog)|@\/components\/detail-panel\/log-section|@\/lib\/jobs\/job-details)$/;

  /** The source file an `@/` or relative specifier names; null for a package. */
  function sourceFile(specifier: string, fromDir: string): string | null {
    const alias = aliasPath(specifier, fromDir);
    if (!alias.startsWith("@/")) return null;
    const base = join(srcDir, alias.slice(2));
    return (
      [
        `${base}.ts`,
        `${base}.tsx`,
        join(base, "index.ts"),
        join(base, "index.tsx"),
      ].find((file) => existsSync(file)) ?? null
    );
  }

  /**
   * The lazy parts `source` reaches through static value imports: its own, and those of each
   * module it imports (one module deeper), as "<first-level import> -> <part>".
   */
  function lazyPartsReached(source: string, fromDir: string): string[] {
    const direct = valueImportsMatching(source, fromDir, lazyParts);
    const deeper = valueImportsMatching(source, fromDir, /^@\//).flatMap(
      (specifier) => {
        const file = sourceFile(specifier, fromDir);
        if (file === null) return [];
        return valueImportsMatching(
          readFileSync(file, "utf8"),
          dirname(file),
          lazyParts,
        ).map((part) => `${specifier} -> ${part}`);
      },
    );
    return [...direct, ...deeper];
  }

  it("reaches the details panel, its log section and the Kill dialog only through dynamic imports, itself or one module deeper", () => {
    const source = readFileSync(join(jobsDir, "jobs-browser.tsx"), "utf8");
    // The deeper check reads every first-level module; it would pass vacuously if none resolved.
    const firstLevel = valueImportsMatching(source, jobsDir, /^@\//);
    expect(firstLevel).toContain("./lazy-jobs-parts");
    expect(
      firstLevel.filter((specifier) => sourceFile(specifier, jobsDir) === null),
    ).toEqual([]);

    expect(lazyPartsReached(source, jobsDir)).toEqual([]);
  });

  it("recognizes the static imports it guards against", () => {
    const source = [
      'import { JobDetailsPanel } from "./jobs-detail-panel";',
      'import { KillJobsDialog } from "./kill-jobs-dialog";',
      'import { LogSection } from "@/components/detail-panel/log-section";',
      'const load = () => import("./jobs-detail-panel");',
    ].join("\n");

    expect(valueImportsMatching(source, jobsDir, lazyParts)).toEqual([
      "./jobs-detail-panel",
      "./kill-jobs-dialog",
      "@/components/detail-panel/log-section",
    ]);
  });

  it("recognizes a lazy part one module deeper", () => {
    // The job page's facts card imports the job details module statically.
    const source = 'import { JobDetailsFacts } from "./job-details-facts";';

    expect(lazyPartsReached(source, jobsDir)).toEqual([
      "./job-details-facts -> @/lib/jobs/job-details",
    ]);
  });
});

describe("the details panel's stand-ins", () => {
  const jobsDir = resolve(__dirname, "..");
  // The band (`PanelBand`, `PanelChip` and their tone classes, through the module or the
  // `detail-panel` barrel) is drawn by the lazy panel only. The placeholder and the load error
  // `/jobs` draws before the panel's chunk is in sit in modules of their own.
  const band = /^@\/components\/detail-panel(?:\/(?:panel-band|index))?$/;

  it("recognizes a value import of the band, through its module or the barrel", () => {
    const source = [
      'import { PanelBand } from "@/components/detail-panel/panel-band";',
      'import { PanelChip } from "@/components/detail-panel";',
      'import type { PanelTone } from "../detail-panel/panel-band";',
      'import { PanelBandPlaceholder } from "@/components/detail-panel/panel-band-placeholder";',
    ].join("\n");

    expect(valueImportsMatching(source, jobsDir, band)).toEqual([
      "@/components/detail-panel/panel-band",
      "@/components/detail-panel",
    ]);
  });

  it.each([
    "lazy-jobs-parts.tsx",
    "../detail-panel/panel-band-placeholder.tsx",
    "../detail-panel/panel-load-error.tsx",
  ])("%s leaves the band to the panel's chunk", (file) => {
    const path = join(jobsDir, file);
    expect(
      valueImportsMatching(readFileSync(path, "utf8"), dirname(path), band),
    ).toEqual([]);
  });
});
