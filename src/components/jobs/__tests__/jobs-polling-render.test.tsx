import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { useGridDensity } from "@/components/shared/grid/use-grid-density";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { settleBackgroundWork } from "@/test-helpers/settle";
import type { JobListItem } from "@/types/workspace";
import { JobsBrowser } from "../jobs-browser";
import { renderJobCell } from "../jobs-table-cells";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

vi.mock("next/navigation", async () => ({
  ...(await (
    await import("@/test-helpers/history-navigation")
  ).historyNavigationMock({ pathname: "/jobs" })),
  useRouter: () => ({ push: vi.fn() }),
}));

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

// Every cell's text goes through `renderJobCell`, so its calls count the cells
// drawn.
vi.mock("../jobs-table-cells", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../jobs-table-cells")>();
  return { ...actual, renderJobCell: vi.fn(actual.renderJobCell) };
});

// The shell is a resizable panel group, which measures its panels.
stubResizableGeometry(800);

// The browser stacks its details panel below `md` (`useStackedLayout`), reading `matchMedia`,
// which jsdom lacks: every query unmatched, these tests run wide, side by side.
beforeEach(() => {
  stubMatchMedia();
});

// The page waits on three requests before its rows draw; on a loaded CI runner
// that can pass the 1 s default of `waitFor` and `findBy*`.
configure({ asyncUtilTimeout: 5_000 });

const runsUrl = "/api/vaxpipe/submissions";
const listUrl = "/api/services/app-service/jobs/enumerate-tasks-filtered";
const summaryUrl = "/api/services/app-service/jobs/summary";

function bvbrcJob(id: string, name: string, status = "completed") {
  return {
    id,
    app: "GenomeAssembly2",
    status,
    submit_time: "2026-10-19T09:55:00Z",
    owner: "test-user",
    parameters: { output_file: name },
  };
}

// A finished run, so the runs list does not poll by itself during the test.
const run = {
  id: "sub_run1",
  state: "COMPLETED",
  sample: "3ft7",
  workflowName: "vaxpipe",
  createdAt: "2026-10-18T09:55:00Z",
  completedAt: "2026-10-18T10:55:00Z",
};

/** Serves the list, the summary and the runs; `jobs()` is read on every list request. */
function serve(jobs: () => ReturnType<typeof bvbrcJob>[]) {
  const hits = { list: 0, runs: 0 };
  server.use(
    http.post(listUrl, () => {
      hits.list += 1;
      const rows = jobs();
      return HttpResponse.json({ jobs: rows, totalTasks: rows.length });
    }),
    http.post(summaryUrl, () =>
      HttpResponse.json({
        taskSummary: { completed: 2 },
        appSummary: { GenomeAssembly2: 2 },
      }),
    ),
    http.get(runsUrl, () => {
      hits.runs += 1;
      return HttpResponse.json({ runs: [run], hasMore: false });
    }),
  );
  return hits;
}

/** The density pick a collection's Columns menu makes: Jobs has no control of its own. */
function DensitySwitch() {
  const [density, setDensity] = useGridDensity();
  return (
    <button
      type="button"
      onClick={() => {
        setDensity(density === "compact" ? "comfortable" : "compact");
      }}
    >
      Switch density
    </button>
  );
}

function renderBrowser() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Preferences = createUiPreferencesWrapper();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <Preferences>
          {children}
          <DensitySwitch />
        </Preferences>
      </QueryClientProvider>
    );
  }
  return render(<JobsBrowser />, { wrapper: Wrapper });
}

const updatedButton = () => screen.getByRole("button", { name: /^Updated/ });

/** Every read has answered: the jobs, the run, and the summary's chips. */
async function waitForAllReads(rowIds: readonly string[]) {
  for (const id of rowIds) {
    await screen.findByRole("checkbox", { name: `Select row ${id}` });
  }
  await screen.findByRole("button", { name: /^\d+ completed$/ });
  await settleBackgroundWork();
}

/** Presses Refresh and waits for both reads it starts to land. */
async function refresh(hits: { list: number; runs: number }) {
  const before = { ...hits };
  await userEvent.click(updatedButton());
  await waitFor(() => {
    expect(hits.list).toBeGreaterThan(before.list);
    expect(hits.runs).toBeGreaterThan(before.runs);
  });
  await waitFor(() => {
    expect(updatedButton()).toHaveAttribute("aria-busy", "false");
  });
  await settleBackgroundWork();
}

const checkedRows = () =>
  screen
    .queryAllByRole("checkbox", { name: /^Select row /, checked: true })
    .map((box) => box.getAttribute("aria-label"));

preloadFileTableBody();

beforeEach(() => {
  history.replaceState(null, "", "/jobs");
});

describe("JobsBrowser polling", () => {
  it("a poll with unchanged jobs re-renders no cell", async () => {
    const hits = serve(() => [
      bvbrcJob("9000001", "my assembly"),
      bvbrcJob("9000002", "another assembly"),
    ]);
    renderBrowser();
    await waitForAllReads(["9000001", "9000002", "sub_run1"]);
    vi.mocked(renderJobCell).mockClear();

    await refresh(hits);

    expect(renderJobCell).not.toHaveBeenCalled();
  });

  it("a poll that changes one job redraws that job's row alone", async () => {
    let status = "running";
    const hits = serve(() => [
      bvbrcJob("9000001", "my assembly", status),
      bvbrcJob("9000002", "another assembly"),
    ]);
    renderBrowser();
    await waitForAllReads(["9000001", "9000002", "sub_run1"]);
    expect(
      within(screen.getByRole("row", { name: /9000001/ })).getByText("Running"),
    ).toBeInTheDocument();
    vi.mocked(renderJobCell).mockClear();

    status = "completed";
    await refresh(hits);

    const drawn = new Set(
      vi.mocked(renderJobCell).mock.calls.map(([job]: [JobListItem, string]) => job.id),
    );
    expect([...drawn]).toEqual(["9000001"]);
    expect(
      within(screen.getByRole("row", { name: /9000001/ })).getByText("Completed"),
    ).toBeInTheDocument();
  });

  // The rows take their height from the table's `--grid-row-h`, so a density pick redraws no cell
  // (`areJobRowPropsEqual` has no density to compare).
  it("a density switch resizes the rows and re-renders no cell", async () => {
    serve(() => [
      bvbrcJob("9000001", "my assembly"),
      bvbrcJob("9000002", "another assembly"),
    ]);
    renderBrowser();
    await waitForAllReads(["9000001", "9000002", "sub_run1"]);
    const region = screen.getByRole("region", { name: "Jobs list" });
    expect(region.style.getPropertyValue("--grid-row-h")).toBe("26px");
    vi.mocked(renderJobCell).mockClear();

    await userEvent.click(screen.getByRole("button", { name: "Switch density" }));

    expect(region.style.getPropertyValue("--grid-row-h")).toBe("32px");
    expect(renderJobCell).not.toHaveBeenCalled();
  });

  // A row the poll left alone keeps its element, so its handlers must still
  // read the list the poll brought: here a job appears between the anchor and
  // the row Shift-clicked, which did not redraw.
  it("a row kept across a poll ranges over the polled list", async () => {
    let rows = [bvbrcJob("9000001", "first"), bvbrcJob("9000003", "third")];
    const hits = serve(() => rows);
    const user = userEvent.setup();
    renderBrowser();
    await waitForAllReads(["9000001", "9000003", "sub_run1"]);

    await user.click(screen.getByRole("checkbox", { name: "Select row 9000003" }));
    rows = [rows[0], bvbrcJob("9000002", "second"), rows[1]];
    await refresh(hits);
    await screen.findByRole("checkbox", { name: "Select row 9000002" });

    await user.keyboard("{Shift>}");
    await user.click(screen.getByRole("checkbox", { name: "Select row 9000001" }));
    await user.keyboard("{/Shift}");

    expect(checkedRows()).toEqual([
      "Select row 9000001",
      "Select row 9000002",
      "Select row 9000003",
    ]);
  });
});
