import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { useRef, useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryClientWrapper } from "@/test-helpers/react";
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
    await act(async () => {
      panelGate.open();
      await lazy.preloadJobDetailsPanel();
    });

    expect(screen.getByTestId("panel-band")).toHaveTextContent("my assembly");
    expect(loads.panel).toBe(2);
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
          preloadKillJobsDialog();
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

  it("starts the dialog's chunk on preload, before any open", async () => {
    lazy.preloadKillJobsDialog();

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
