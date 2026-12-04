import {
  act,
  configure,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delay, http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { JobsBrowser } from "../jobs-browser";

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", async () => ({
  ...(await (
    await import("@/test-helpers/history-navigation")
  ).historyNavigationMock({ pathname: "/jobs" })),
  // One push for every render, so a test can see where a row opened.
  useRouter: () => ({ push: routerPush }),
}));

// The jobs shell is a resizable panel group, which measures its panels.
stubResizableGeometry(800);

// The page waits on three requests, and its rows stay skeleton cells until all three
// answer; on a loaded CI runner that can pass the 1 s default of `waitFor` and `findBy*`.
const asyncUtilTimeoutMs = 5_000;
configure({ asyncUtilTimeout: asyncUtilTimeoutMs });

const runsUrl = "/api/vaxpipe/submissions";
const listUrl = "/api/services/app-service/jobs/enumerate-tasks-filtered";
const summaryUrl = "/api/services/app-service/jobs/summary";
const outageMessage =
  "The BV-BRC job service did not respond: connection timed out after 10 s.";

const job = {
  id: "9000001",
  app: "GenomeAssembly2",
  status: "completed",
  submit_time: "2026-10-19T09:55:00Z",
  owner: "test-user",
  parameters: { output_file: "my assembly" },
};

function okSummary() {
  return HttpResponse.json({
    taskSummary: { completed: 1 },
    appSummary: { GenomeAssembly2: 1 },
  });
}

function outage() {
  return HttpResponse.json(
    { error: outageMessage, code: "upstream_timeout" },
    { status: 504 },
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
        <Preferences>{children}</Preferences>
      </QueryClientProvider>
    );
  }
  return { queryClient, ...render(<JobsBrowser />, { wrapper: Wrapper }) };
}

// The page also reads the user's Vaxpipe runs; these tests are about BV-BRC jobs, so there are none.
beforeEach(() => {
  server.use(
    http.get(runsUrl, () => HttpResponse.json({ runs: [], hasMore: false })),
  );
});

describe("JobsBrowser load states", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it("says nothing about the number of jobs while the first load is in flight", async () => {
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async () => {
        await delay("infinite");
        return HttpResponse.json({ jobs: [], totalTasks: 0 });
      }),
    );

    renderBrowser();

    expect(await screen.findByText("Loading jobs…")).toBeInTheDocument();
    expect(screen.queryByText(/no jobs/i)).toBeNull();
  });

  it("replaces the table with the real reason and a Retry when the list fails", async () => {
    let failing = true;
    let releaseRetry: () => void = () => undefined;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async () => {
        if (failing) return outage();
        await new Promise<void>((resolve) => {
          releaseRetry = resolve;
        });
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
    );

    renderBrowser();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not load jobs")).toBeInTheDocument();
    expect(within(alert).getByText(outageMessage)).toBeInTheDocument();
    expect(screen.queryByText(/no jobs/i)).toBeNull();
    expect(screen.queryByText(/showing/i)).toBeNull();
    expect(screen.queryByRole("region", { name: "Jobs list" })).toBeNull();

    failing = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(
      await within(alert).findByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    expect(alert).toBeInTheDocument();
    expect(within(alert).getByText(outageMessage)).toBeInTheDocument();
    expect(screen.queryByText("Loading jobs…")).toBeNull();
    expect(screen.queryByText(/no jobs|showing/i)).toBeNull();
    expect(screen.queryByRole("region", { name: "Jobs list" })).toBeNull();

    act(() => {
      releaseRetry();
    });

    expect(await screen.findByText("my assembly")).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();
    expect(screen.getByText(/of 1 jobs/)).toBeInTheDocument();
  });

  it("insets the load error by the same 12px as the title band above it", async () => {
    server.use(http.post(summaryUrl, okSummary), http.post(listUrl, outage));

    renderBrowser();

    // The alert's own `px-4` is its inner padding; the wrapper is what lines
    // its edge up with the "Jobs" title.
    const wrapper = (await screen.findByRole("alert")).parentElement;
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveClass("px-gutter");
    expect(wrapper).not.toHaveClass("px-4");
  });

  it("drops the kept error when another filter is picked during a retry", async () => {
    let failing = true;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async () => {
        if (failing) return outage();
        await delay("infinite");
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
    );

    renderBrowser();
    const alert = await screen.findByRole("alert");
    failing = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await within(alert).findByRole("button", { name: "Retrying…" });

    await userEvent.click(screen.getByRole("checkbox", { name: /archived/i }));

    expect(await screen.findByText("Loading jobs…")).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();
  });

  it("keeps the rows and adds a non-blocking notice when a later poll fails", async () => {
    let failing = false;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        failing ? outage() : HttpResponse.json({ jobs: [job], totalTasks: 1 }),
      ),
    );

    const { queryClient } = renderBrowser();
    expect(await screen.findByText("my assembly")).toBeInTheDocument();

    failing = true;
    await act(() => queryClient.refetchQueries({ queryKey: ["jobs-filtered"] }));

    const notice = await screen.findByText(
      (_, element) =>
        element?.getAttribute("role") === "status" &&
        element.textContent.includes("Could not refresh jobs"),
    );
    expect(notice).toHaveTextContent(outageMessage);
    expect(screen.getByText("my assembly")).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();

    let releaseRetry: () => void = () => undefined;
    server.use(
      http.post(listUrl, async () => {
        await new Promise<void>((resolve) => {
          releaseRetry = resolve;
        });
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
    );
    await userEvent.click(within(notice).getByRole("button", { name: "Retry" }));
    expect(
      await within(notice).findByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    expect(screen.getByText("my assembly")).toBeInTheDocument();

    act(() => {
      releaseRetry();
    });
    await waitFor(() => {
      expect(screen.queryByText("Could not refresh jobs")).toBeNull();
    });
  });

  it("still shows the empty state once a list really comes back empty", async () => {
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () => HttpResponse.json({ jobs: [], totalTasks: 0 })),
    );

    renderBrowser();

    await waitFor(() => {
      expect(screen.getAllByText("No jobs found")).toHaveLength(2);
    });
    expect(screen.getByRole("region", { name: "Jobs list" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("pads the title and toolbar band on the 12px scale", async () => {
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 1 })),
    );

    renderBrowser();

    // The nearest vertical stack above the title, whatever its wrapper depth.
    const band = (
      await screen.findByRole("heading", { level: 1, name: "Jobs" })
    ).closest("[class*='space-y-']");
    expect(band).not.toBeNull();
    expect(band).toHaveClass("px-gutter", "py-3");
    expect(band).toHaveClass("space-y-flow");
    expect(band).not.toHaveClass("p-4");
    expect(band).not.toHaveClass("space-y-4");
  });

  it("says the counts and the service list are unavailable when the summary fails", async () => {
    server.use(
      http.post(summaryUrl, outage),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 1 })),
    );

    renderBrowser();

    expect(
      await screen.findByText(
        `Job counts and the service list are unavailable: ${outageMessage}`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("my assembly")).toBeInTheDocument();
  });

  it("gives one outage's reason once when both the list and the summary fail", async () => {
    server.use(http.post(summaryUrl, outage), http.post(listUrl, outage));

    renderBrowser();

    expect(await screen.findByText("Could not load jobs")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(outageMessage, { exact: false })).toHaveLength(1);
    });
    expect(
      screen.queryByText(/Job counts and the service list are unavailable/),
    ).toBeNull();
  });

  it("flags the counts as out of date when a later summary refresh fails", async () => {
    let failing = false;
    server.use(
      http.post(summaryUrl, () => (failing ? outage() : okSummary())),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 1 })),
    );

    const { queryClient } = renderBrowser();
    expect(await screen.findByText("my assembly")).toBeInTheDocument();
    expect(await screen.findByText("completed:")).toBeInTheDocument();

    failing = true;
    await act(() => queryClient.refetchQueries({ queryKey: ["jobs-summary"] }));

    const note = await screen.findByText(
      (_, element) =>
        element?.getAttribute("role") === "status" &&
        element.textContent.includes("Counts may be out of date"),
    );
    expect(note).toHaveTextContent(outageMessage);
    expect(screen.getByText("completed:")).toBeInTheDocument();
    expect(
      screen.queryByText(/Job counts and the service list are unavailable/),
    ).toBeNull();
  });

  it("gives one outage's reason once when both reads fail after loading", async () => {
    let failing = false;
    server.use(
      http.post(summaryUrl, () => (failing ? outage() : okSummary())),
      http.post(listUrl, () =>
        failing ? outage() : HttpResponse.json({ jobs: [job], totalTasks: 1 }),
      ),
    );

    const { queryClient } = renderBrowser();
    expect(await screen.findByText("my assembly")).toBeInTheDocument();
    expect(await screen.findByText("completed:")).toBeInTheDocument();

    failing = true;
    await act(() =>
      Promise.all([
        queryClient.refetchQueries({ queryKey: ["jobs-summary"] }),
        queryClient.refetchQueries({ queryKey: ["jobs-filtered"] }),
      ]),
    );

    expect(await screen.findByText("Could not refresh jobs")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(outageMessage, { exact: false })).toHaveLength(1);
    });
    expect(screen.queryByText(/Counts may be out of date/)).toBeNull();
    expect(screen.getByText("completed:")).toBeInTheDocument();
  });

  it("keeps a service filter from the address in the list when the summary fails", async () => {
    history.replaceState(null, "", "/jobs?service=GenomeAssembly2");
    server.use(
      http.post(summaryUrl, outage),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 1 })),
    );

    renderBrowser();

    expect(
      await screen.findByRole("combobox", { name: "Filter by service" }),
    ).toHaveTextContent("Genome Assembly");
  });
});

function heldResponse() {
  let release: (response: Response) => void = () => undefined;
  const response = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { response, release };
}

describe("JobsBrowser queued count", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it.each([["pending"], ["init"]])(
    "shows queued: 1 for a summary of {%s: 1}",
    async (status) => {
      server.use(
        http.post(summaryUrl, () =>
          HttpResponse.json({
            taskSummary: { [status]: 1 },
            appSummary: { GenomeAssembly2: 1 },
          }),
        ),
        http.post(listUrl, () =>
          HttpResponse.json({ jobs: [{ ...job, status }], totalTasks: 1 }),
        ),
      );

      renderBrowser();

      await waitFor(() => {
        const label = screen.getByText(/^queued:/);
        expect(label).toHaveTextContent("queued: 1");
      });
    },
  );
});

describe("JobsBrowser failed count", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it.each([["failed"], ["error"]])(
    "shows failed: 1 for a summary of {%s: 1}",
    async (status) => {
      server.use(
        http.post(summaryUrl, () =>
          HttpResponse.json({
            taskSummary: { [status]: 1 },
            appSummary: { GenomeAssembly2: 1 },
          }),
        ),
        http.post(listUrl, () =>
          HttpResponse.json({ jobs: [{ ...job, status }], totalTasks: 1 }),
        ),
      );

      renderBrowser();

      await waitFor(() => {
        const label = screen.getByText(/^failed:/);
        expect(label).toHaveTextContent("failed: 1");
      });
    },
  );
});

describe("JobsBrowser failed filter", () => {
  it("keeps failed and error rows and drops the rest", async () => {
    history.replaceState(null, "", "/jobs?status=failed");
    const rows = [
      { ...job, id: "9000021", status: "failed" },
      { ...job, id: "9000022", status: "error" },
      { ...job, id: "9000023", status: "completed" },
    ];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );

    renderBrowser();

    expect(await screen.findByText("9000021")).toBeInTheDocument();
    expect(screen.getByText("9000022")).toBeInTheDocument();
    expect(screen.queryByText("9000023")).toBeNull();
  });
});

describe("JobsBrowser service names (DXKBCORE-409)", () => {
  it("shows each row's display name and finds it by that name", async () => {
    history.replaceState(null, "", "/jobs?q=blast");
    const rows = [
      { ...job, id: "9000031", app: "Homology" },
      { ...job, id: "9000032", app: "StabiliNNator" },
    ];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );

    renderBrowser();

    const row = (await screen.findByText("9000031")).closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("BLAST")).toHaveAttribute(
      "title",
      "BLAST",
    );
    expect(screen.queryByText("9000032")).toBeNull();
  });

  it("does not split StabiliNNator at its capitals", async () => {
    history.replaceState(null, "", "/jobs");
    const rows = [{ ...job, id: "9000033", app: "StabiliNNator" }];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );

    renderBrowser();

    const row = (await screen.findByText("9000033")).closest("tr");
    expect(within(row as HTMLElement).getByText("StabiliNNator")).toBeInTheDocument();
    expect(screen.queryByText("Stabili N Nator")).toBeNull();
  });
});

describe("JobsBrowser queued filter", () => {
  it("keeps queued, pending and init rows and drops the rest", async () => {
    history.replaceState(null, "", "/jobs?status=queued");
    const rows = [
      { ...job, id: "9000011", status: "queued" },
      { ...job, id: "9000012", status: "pending" },
      { ...job, id: "9000013", status: "init" },
      { ...job, id: "9000014", status: "completed" },
    ];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );

    renderBrowser();

    expect(await screen.findByText("9000011")).toBeInTheDocument();
    expect(screen.getByText("9000012")).toBeInTheDocument();
    expect(screen.getByText("9000013")).toBeInTheDocument();
    expect(screen.queryByText("9000014")).toBeNull();
  });
});

describe("JobsBrowser background polls during an outage", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it("keeps the load error up while a back-off poll is in flight", async () => {
    let poll: ReturnType<typeof heldResponse> | null = null;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () => poll?.response ?? outage()),
    );

    const { queryClient } = renderBrowser();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(outageMessage);

    const held = heldResponse();
    poll = held;
    act(() => {
      void queryClient.refetchQueries({ queryKey: ["jobs-filtered"] });
    });
    await waitFor(() => {
      expect(
        queryClient.getQueryCache().find({ queryKey: ["jobs-filtered"], exact: false })
          ?.state.fetchStatus,
      ).toBe("fetching");
    });

    expect(screen.getByText("Could not load jobs")).toBeInTheDocument();
    expect(screen.getByText(outageMessage)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    expect(screen.queryByText("Loading jobs…")).toBeNull();
    expect(screen.queryByRole("region", { name: "Jobs list" })).toBeNull();

    act(() => {
      held.release(HttpResponse.json({ jobs: [job], totalTasks: 1 }));
    });
    expect(await screen.findByText("my assembly")).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();
  });

  it("never shows the previous page's rows for a page that failed", async () => {
    const firstPageJob = { ...job, id: "1000001", parameters: { output_file: "page one job" } };
    let secondPage: ReturnType<typeof heldResponse> | null = null;
    history.replaceState(null, "", "/jobs?pageSize=25");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        const { offset } = (await request.json()) as { offset: number };
        if (offset === 0) {
          return HttpResponse.json({ jobs: [firstPageJob], totalTasks: 60 });
        }
        return secondPage?.response ?? outage();
      }),
    );

    const { queryClient } = renderBrowser();
    expect(await screen.findByText("page one job")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("Could not load jobs")).toBeInTheDocument();
    expect(screen.queryByText("page one job")).toBeNull();

    secondPage = heldResponse();
    act(() => {
      void queryClient.refetchQueries({ queryKey: ["jobs-filtered", 25] });
    });
    await waitFor(() => {
      expect(
        queryClient.getQueryCache().find({ queryKey: ["jobs-filtered", 25], exact: false })
          ?.state.fetchStatus,
      ).toBe("fetching");
    });
    expect(screen.getByText("Could not load jobs")).toBeInTheDocument();
    expect(screen.queryByText("page one job")).toBeNull();
    expect(screen.queryByText(/showing/i)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Page 1" }));
    expect(await screen.findByText("page one job")).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("Could not load jobs")).toBeInTheDocument();
    expect(screen.getByText(outageMessage)).toBeInTheDocument();
    expect(screen.queryByText("page one job")).toBeNull();
  });

  it("keeps the summary's failure note up while its poll is in flight", async () => {
    let poll: ReturnType<typeof heldResponse> | null = null;
    server.use(
      http.post(summaryUrl, () => poll?.response ?? outage()),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 1 })),
    );

    const { queryClient } = renderBrowser();
    const note = `Job counts and the service list are unavailable: ${outageMessage}`;
    expect(await screen.findByText(note)).toBeInTheDocument();

    poll = heldResponse();
    act(() => {
      void queryClient.refetchQueries({ queryKey: ["jobs-summary"] });
    });
    await waitFor(() => {
      expect(
        queryClient.getQueryCache().find({ queryKey: ["jobs-summary"], exact: false })
          ?.state.fetchStatus,
      ).toBe("fetching");
    });

    expect(screen.getByText(note)).toBeInTheDocument();
  });
});

describe("JobsBrowser opening a job", () => {
  const runningJob = {
    ...job,
    id: "9000031",
    status: "running",
    parameters: { output_path: "/test-user/home", output_file: "live run" },
  };
  const completedAssembly = {
    ...job,
    id: "9000032",
    output_path: "/test-user/home/My Jobs",
    output_file: "my assembly",
  };
  const completedBlast = {
    ...job,
    id: "9000033",
    app: "Homology",
    output_path: "/test-user/home",
    output_file: "blast run",
  };

  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
    routerPush.mockClear();
    const rows = [runningJob, completedAssembly, completedBlast];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );
  });

  async function findRow(id: string) {
    return screen.findByRole("row", { name: new RegExp(id) });
  }

  it("opens the job page when a running job is double-clicked, with no Job not found dialog", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.dblClick(await findRow("9000031"));

    expect(routerPush).toHaveBeenCalledWith("/jobs/9000031");
    expect(screen.queryByRole("alertdialog", { name: "Job not found" })).toBeNull();
  });

  it("opens the job page when Enter is pressed on a selected running job", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.click(await findRow("9000031"));
    screen.getByRole("region", { name: "Jobs list" }).focus();
    await user.keyboard("{Enter}");

    expect(routerPush).toHaveBeenCalledWith("/jobs/9000031");
    expect(screen.queryByRole("alertdialog", { name: "Job not found" })).toBeNull();
  });

  it("opens the job page from VIEW for a running job", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.click(await findRow("9000031"));
    await user.click(screen.getByRole("button", { name: "VIEW" }));

    expect(routerPush).toHaveBeenCalledWith("/jobs/9000031");
    expect(screen.queryByRole("alertdialog", { name: "Job not found" })).toBeNull();
  });

  it("opens the job page for a completed job whose app has a result view", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.dblClick(await findRow("9000033"));

    expect(routerPush).toHaveBeenCalledWith("/jobs/9000033");
  });

  it("still opens the output folder for a completed job whose app has no result view", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.dblClick(await findRow("9000032"));

    expect(routerPush).toHaveBeenCalledWith(
      "/workspace/test-user/home/My%20Jobs/my%20assembly",
    );
  });

  it("keeps SHOW opening the output folder of a job that has a job page", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.click(await findRow("9000033"));
    await user.click(screen.getByRole("button", { name: "SHOW" }));

    expect(routerPush).toHaveBeenCalledWith("/workspace/test-user/home");
  });

  it("explains a finished job with no output folder and no result view as deleted or folderless", async () => {
    const folderless = { ...job, id: "9000034", parameters: {} };
    server.use(
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [folderless], totalTasks: 1 }),
      ),
    );
    const user = userEvent.setup();
    renderBrowser();

    await user.dblClick(await findRow("9000034"));

    const dialog = await screen.findByRole("alertdialog", { name: "Job not found" });
    expect(dialog).toHaveTextContent(
      "This job was deleted, or it recorded no output folder.",
    );
    expect(dialog).not.toHaveTextContent(/still be processing/);
    expect(routerPush).not.toHaveBeenCalled();
  });
});
