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

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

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

    await userEvent.click(
      await screen.findByRole("button", { name: "Filters, 1 active" }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "Service: Genome Assembly" }),
    );
    expect(
      within(
        screen.getByRole("listbox", { name: "Service values" }),
      ).getByRole("option", { name: /Genome Assembly/ }),
    ).toHaveAttribute("aria-selected", "true");
  });
});

describe("JobsBrowser date range from the address", () => {
  it.each([
    ["within a month", "2026-09-01", "2026-09-10", "2026-09-11", "Between Sep 1, 2026 → Sep 10, 2026"],
    ["ending on a month's last day", "2026-09-21", "2026-09-30", "2026-10-01", "Between Sep 21, 2026 → Sep 30, 2026"],
  ])(
    "reads only jobs in the range %s, counting its last day in full",
    async (_name, from, to, endTime, label) => {
      history.replaceState(null, "", `/jobs?from=${from}&to=${to}`);
      const listBodies: Record<string, unknown>[] = [];
      server.use(
        http.post(summaryUrl, okSummary),
        http.post(listUrl, async ({ request }) => {
          listBodies.push((await request.json()) as Record<string, unknown>);
          return HttpResponse.json({ jobs: [job], totalTasks: 1 });
        }),
      );

      renderBrowser();

      expect(await screen.findByRole("button", { name: label })).toBeInTheDocument();
      await waitFor(() => {
        expect(listBodies.length).toBeGreaterThan(0);
      });
      for (const body of listBodies) {
        expect(body).toMatchObject({ start_time: from, end_time: endTime });
      }
    },
  );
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

describe("JobsBrowser status filter", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it("sends the selected groups and shows the server's total", async () => {
    history.replaceState(null, "", "/jobs?status=failed&status=running");
    const bodies: unknown[] = [];
    // The server answers the filter: every row it sends is listed, and its total is the list's.
    const rows = [
      { ...job, id: "9000021", status: "failed" },
      { ...job, id: "9000022", status: "in-progress" },
    ];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ jobs: rows, totalTasks: 57 });
      }),
    );

    renderBrowser();

    expect(await screen.findByText("9000021")).toBeInTheDocument();
    expect(screen.getByText("9000022")).toBeInTheDocument();
    expect(bodies[0]).toEqual(
      expect.objectContaining({ statuses: ["running", "failed"] }),
    );
    expect(screen.getByText("Showing 1–2 of 57 jobs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 1" })).toBeInTheDocument();
  });

  it("sends no statuses for the whole list", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
    );

    renderBrowser();

    expect(await screen.findByText("9000001")).toBeInTheDocument();
    expect(bodies[0]).not.toHaveProperty("statuses");
  });

  it("caps the pages for a multi-status filter", async () => {
    history.replaceState(null, "", "/jobs?status=failed&status=running");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job], totalTasks: 12345 }),
      ),
    );

    renderBrowser();

    expect(
      await screen.findByText(
        "Showing the first 5,000 of 12,345 jobs. Choose a single status, or narrow the dates, to page further.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 25" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Page 62" })).toBeNull();
  });

  it("caps the pages for one group of several statuses, advising only the dates", async () => {
    history.replaceState(null, "", "/jobs?status=failed");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job], totalTasks: 12345 }),
      ),
    );

    renderBrowser();

    expect(
      await screen.findByText(
        "Showing the first 5,000 of 12,345 jobs. Narrow the dates to page further.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 25" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Page 26" })).toBeNull();
  });

  it("shows the cap's last page for an address past it, instead of the route's refusal", async () => {
    history.replaceState(null, "", "/jobs?status=failed&page=30");
    const bodies: { offset?: number; limit?: number }[] = [];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return HttpResponse.json({ jobs: [job], totalTasks: 12345 });
      }),
    );

    renderBrowser();

    expect(
      await screen.findByRole("button", { name: "Page 25" }),
    ).toHaveAttribute("aria-current", "page");
    expect(bodies).toEqual([
      expect.objectContaining({ offset: 4800, limit: 200 }),
    ]);
    expect(screen.queryByText("Could not load jobs")).toBeNull();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    // The address keeps the page it asked for, as it does for any page past the total.
    expect(window.location.search).toBe("?status=failed&page=30");

    await userEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(window.location.search).toBe("?status=failed&page=24");
  });

  it("pages a single raw status to the end of the list", async () => {
    history.replaceState(null, "", "/jobs?status=completed");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job], totalTasks: 12345 }),
      ),
    );

    renderBrowser();

    expect(await screen.findByText("Showing 1–1 of 12,345 jobs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 62" })).toBeInTheDocument();
    expect(screen.queryByText(/Showing the first/)).toBeNull();
  });

  it("asks the server again, from page 1, when a status is picked in Filters", async () => {
    history.replaceState(null, "", "/jobs?page=2");
    const bodies: { statuses?: string[]; offset?: number }[] = [];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return HttpResponse.json({ jobs: [job], totalTasks: 400 });
      }),
    );

    renderBrowser();
    await screen.findByText("9000001");

    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    await userEvent.click(
      within(
        await screen.findByRole("listbox", { name: "Status values" }),
      ).getByRole("option", { name: /Queued/ }),
    );

    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(
        expect.objectContaining({ statuses: ["queued"], offset: 0 }),
      );
    });
    expect(window.location.search).toBe("?status=queued");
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
