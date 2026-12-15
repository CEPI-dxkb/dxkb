import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { delay, http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { server } from "@/test-helpers/msw-server";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import {
  panelShares,
  pressOnSeparator,
  resizeResizableGroups,
  stubResizableGeometry,
} from "@/test-helpers/resizable";
import { jobsPanelIds } from "@/constants/jobs-panels";
import type { UiPreferences } from "@/lib/ui-preferences/definitions";
import { toLocalDateParam } from "@/lib/jobs/jobs-url-state";
import { JobsBrowser } from "../jobs-browser";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";
import { settleBackgroundWork } from "@/test-helpers/settle";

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

// The browser stacks its details panel below `md` (`useStackedLayout`), reading `matchMedia`,
// which jsdom lacks: every query unmatched, these tests run wide, side by side.
beforeEach(() => {
  stubMatchMedia();
});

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

function renderBrowser(preferences: Partial<UiPreferences> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Preferences = createUiPreferencesWrapper(preferences);
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <Preferences>{children}</Preferences>
        <Toaster />
      </QueryClientProvider>
    );
  }
  return { queryClient, ...render(<JobsBrowser />, { wrapper: Wrapper }) };
}

preloadFileTableBody();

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

  it("keeps the table under the real reason and a Retry when the list fails, and fills it on recovery", async () => {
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
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled();
    // The table stays: its header, one row saying the results failed, and a footer that gives no
    // count.
    const region = screen.getByRole("region", { name: "Jobs list" });
    const table = within(region).getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: /service/i }),
    ).toBeInTheDocument();
    expect(
      within(table).getByText("Results could not be loaded."),
    ).toBeInTheDocument();
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/no jobs/i)).toBeNull();
    expect(screen.queryByText(/showing/i)).toBeNull();

    failing = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(
      await within(alert).findByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    expect(alert).toBeInTheDocument();
    expect(within(alert).getByText(outageMessage)).toBeInTheDocument();
    expect(screen.queryByText("Loading jobs…")).toBeNull();
    expect(screen.queryByText(/no jobs|showing/i)).toBeNull();
    expect(screen.getByText("Results could not be loaded.")).toBeInTheDocument();

    act(() => {
      releaseRetry();
    });

    expect(await screen.findByText("my assembly")).toBeInTheDocument();
    expect(screen.queryByText("Could not load jobs")).toBeNull();
    expect(screen.queryByText("Results could not be loaded.")).toBeNull();
    expect(screen.getByText(/of 1 jobs/)).toBeInTheDocument();
    // The same table drew the rows: recovery did not remount it.
    expect(within(screen.getByRole("region", { name: "Jobs list" })).getByRole("table")).toBe(
      table,
    );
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

    await userEvent.click(screen.getByRole("switch", { name: /archived/i }));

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
        `Counts unavailable: ${outageMessage}`,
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
      screen.queryByText(/Counts unavailable/),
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
    expect(await screen.findByRole("button", { name: "1 completed" })).toBeInTheDocument();

    failing = true;
    await act(() => queryClient.refetchQueries({ queryKey: ["jobs-summary"] }));

    const note = await screen.findByText(
      (_, element) =>
        element?.getAttribute("role") === "status" &&
        element.textContent.includes("Counts may be out of date"),
    );
    expect(note).toHaveTextContent(outageMessage);
    expect(screen.getByRole("button", { name: "1 completed" })).toBeInTheDocument();
    expect(
      screen.queryByText(/Counts unavailable/),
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
    expect(await screen.findByRole("button", { name: "1 completed" })).toBeInTheDocument();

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
    expect(screen.getByRole("button", { name: "1 completed" })).toBeInTheDocument();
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

describe("JobsBrowser footer", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it("keeps both picks when two chips are pressed before the URL update renders", async () => {
    history.replaceState(null, "", "/jobs");
    server.use(
      http.post(summaryUrl, () =>
        HttpResponse.json({
          taskSummary: { failed: 3, running: 2 },
          appSummary: { GenomeAssembly2: 5 },
        }),
      ),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 1 })),
    );

    renderBrowser();

    const running = await screen.findByRole("button", { name: "2 running" });
    const failed = screen.getByRole("button", { name: "3 failed" });
    // One act: the second click runs before the first pick re-renders the chips.
    act(() => {
      fireEvent.click(running);
      fireEvent.click(failed);
    });
    await waitFor(() => {
      expect(new URL(window.location.href).searchParams.getAll("status")).toEqual(
        ["running", "failed"],
      );
    });
  });

  it("a chip adds its group to the Status set and a second click removes it", async () => {
    history.replaceState(null, "", "/jobs?status=failed");
    const bodies: { statuses?: string[] }[] = [];
    server.use(
      http.post(summaryUrl, () =>
        HttpResponse.json({
          taskSummary: { failed: 3, running: 2 },
          appSummary: { GenomeAssembly2: 5 },
        }),
      ),
      http.post(listUrl, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
    );

    renderBrowser();

    expect(
      await screen.findByRole("button", { name: "3 failed" }),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(await screen.findByText("my assembly"));
    expect(screen.getByRole("row", { name: /my assembly/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "2 running" }));
    await waitFor(() => {
      expect(
        screen.getByRole("row", { name: /my assembly/ }),
      ).toHaveAttribute("aria-selected", "false");
    });
    await waitFor(() => {
      expect(new URL(window.location.href).searchParams.getAll("status")).toEqual(
        ["running", "failed"],
      );
    });
    await waitFor(() => {
      expect(bodies.at(-1)).toEqual(
        expect.objectContaining({ statuses: ["running", "failed"] }),
      );
    });
    expect(screen.getByRole("button", { name: "2 running" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await userEvent.click(screen.getByRole("button", { name: "2 running" }));
    await waitFor(() => {
      expect(new URL(window.location.href).searchParams.getAll("status")).toEqual(
        ["failed"],
      );
    });
  });

  it("Refresh re-reads both the jobs and the Vaxpipe runs", async () => {
    const hits = { list: 0, runs: 0 };
    server.use(
      http.post(listUrl, () => {
        hits.list++;
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
      http.get(runsUrl, () => {
        hits.runs++;
        return HttpResponse.json({ runs: [], hasMore: false });
      }),
      http.post(summaryUrl, okSummary),
    );

    renderBrowser();

    await screen.findByRole("button", { name: /^Updated/ });
    await screen.findByText("my assembly");
    const before = { ...hits };
    await userEvent.click(screen.getByRole("button", { name: /^Updated/ }));
    await waitFor(() => {
      expect(hits.list).toBeGreaterThan(before.list);
      expect(hits.runs).toBeGreaterThan(before.runs);
    });
  });

  it("refuses Refresh while the jobs or the runs are being read, so a press starts no second read", async () => {
    const hits = { list: 0, runs: 0 };
    const held = { list: false, runs: false };
    const release = { list: () => undefined, runs: () => undefined } as Record<
      "list" | "runs",
      () => void
    >;
    const hold = (which: "list" | "runs") =>
      held[which]
        ? new Promise<void>((resolve) => {
            release[which] = resolve;
          })
        : Promise.resolve();
    server.use(
      http.post(listUrl, async () => {
        hits.list++;
        await hold("list");
        return HttpResponse.json({ jobs: [job], totalTasks: 1 });
      }),
      http.get(runsUrl, async () => {
        hits.runs++;
        await hold("runs");
        return HttpResponse.json({ runs: [], hasMore: false });
      }),
      http.post(summaryUrl, okSummary),
    );

    renderBrowser();
    await screen.findByText("my assembly");
    const refresh = () => screen.getByRole("button", { name: /^Updated/ });
    await waitFor(() => {
      expect(refresh()).not.toHaveAttribute("aria-disabled", "true");
    });

    // Only the runs read is held: Refresh waits for it too.
    held.runs = true;
    await userEvent.click(refresh());
    await waitFor(() => {
      expect(refresh()).toHaveAttribute("aria-disabled", "true");
    });
    await waitFor(() => {
      expect(hits.list).toBe(2);
    });
    const during = { ...hits };
    await userEvent.click(refresh());
    await settleBackgroundWork();
    expect(hits).toEqual(during);

    held.runs = false;
    act(() => {
      release.runs();
    });
    await waitFor(() => {
      expect(refresh()).not.toHaveAttribute("aria-disabled", "true");
    });
    await userEvent.click(refresh());
    await waitFor(() => {
      expect(hits.list).toBe(3);
      expect(hits.runs).toBe(3);
    });
  });
});

describe("JobsBrowser queued count", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it.each([["pending"], ["init"]])(
    "counts one queued job for a summary of {%s: 1}",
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

      expect(
        await screen.findByRole("button", { name: "1 queued" }),
      ).toBeInTheDocument();
    },
  );
});

describe("JobsBrowser failed count", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it.each([["failed"], ["error"]])(
    "counts one failed job for a summary of {%s: 1}",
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

      expect(
        await screen.findByRole("button", { name: "1 failed" }),
      ).toBeInTheDocument();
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
    expect(screen.getByText("Showing 1-2 of 57 jobs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: "25" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "62" })).toBeNull();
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
    expect(screen.getByRole("button", { name: "25" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "26" })).toBeNull();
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
      await screen.findByRole("button", { name: "25" }),
    ).toHaveAttribute("aria-current", "page");
    expect(bodies).toEqual([
      expect.objectContaining({ offset: 4800, limit: 200 }),
    ]);
    expect(screen.queryByText("Could not load jobs")).toBeNull();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    // The address keeps the page it asked for, as it does for any page past the total.
    expect(window.location.search).toBe("?status=failed&page=30");

    await userEvent.click(screen.getByRole("button", { name: "Prev page" }));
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

    expect(await screen.findByText("Showing 1-1 of 12,345 jobs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "62" })).toBeInTheDocument();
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
    expect(screen.getByText("Results could not be loaded.")).toBeInTheDocument();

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

    await userEvent.click(screen.getByRole("button", { name: "1" }));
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
    const note = `Counts unavailable: ${outageMessage}`;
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

  it("opens the job page from View for a running job", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.click(await findRow("9000031"));
    await user.click(screen.getByRole("button", { name: "View" }));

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

  it("keeps Show folder opening the output folder of a job that has a job page", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.click(await findRow("9000033"));
    await user.click(screen.getByRole("button", { name: "Show folder" }));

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

describe("JobsBrowser selection and Kill", () => {
  const killUrl = "/api/services/app-service/jobs/:id/kill";
  const firstRun = {
    ...job,
    id: "24069866",
    status: "running",
    parameters: { output_file: "first run" },
  };
  const secondRun = {
    ...job,
    id: "24068242",
    status: "running",
    parameters: { output_file: "second run" },
  };
  const finished = {
    ...job,
    id: "24060001",
    status: "completed",
    parameters: { output_file: "finished run" },
  };

  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  function serveJobs(rows: (typeof job)[]) {
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );
  }

  function recordKills() {
    const kills: string[] = [];
    server.use(
      http.post(killUrl, ({ params }) => {
        kills.push(String(params.id));
        return HttpResponse.json({ success: true, message: "" });
      }),
    );
    return kills;
  }

  const rowCheckbox = (id: string) =>
    screen.getByRole("checkbox", { name: `Select row ${id}` });

  // A job's row, found through its checkbox: a row's accessible name is every
  // cell's text, so a role query by row name recomputes it for each row of the
  // page on every retry, which alone can take seconds on a loaded CI runner.
  const jobRow = (id: string) => {
    const row = rowCheckbox(id).closest("tr");
    if (!row) throw new Error(`No table row holds the checkbox of job ${id}`);
    return row;
  };

  const checkedRows = () =>
    screen
      .queryAllByRole("checkbox", { name: /^Select row /, checked: true })
      .map((box) => box.getAttribute("aria-label"));

  it("asks before killing and posts one kill per job", async () => {
    serveJobs([firstRun, secondRun]);
    const kills = recordKills();
    const user = userEvent.setup();
    renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24069866" }),
    );
    await user.keyboard("{Shift>}");
    await user.click(rowCheckbox("24068242"));
    await user.keyboard("{/Shift}");
    await user.click(screen.getByRole("button", { name: "Kill (2 selected)" }));
    expect(kills).toEqual([]);

    const dialog = await screen.findByRole("alertdialog", {
      name: "Kill 2 jobs?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "These 2 jobs will stop and cannot be resumed.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Kill" }));

    await waitFor(() => {
      expect(kills).toEqual(["24069866", "24068242"]);
    });
    expect(
      await screen.findByText(
        "Kill request for Job 24069866 was sent successfully",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Kill request for Job 24068242 was sent successfully",
      ),
    ).toBeInTheDocument();
  });

  it("leaves out a job a poll shows has stopped while the dialog was open, and asks again about the rest", async () => {
    let rows = [firstRun, secondRun];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );
    const kills = recordKills();
    const user = userEvent.setup();
    const { queryClient } = renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24069866" }),
    );
    await user.click(rowCheckbox("24068242"));
    await user.click(screen.getByRole("button", { name: "Kill (2 selected)" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Kill 2 jobs?",
    });

    // A poll while the dialog is open: the first run has completed.
    rows = [{ ...firstRun, status: "completed" }, secondRun];
    await act(async () => {
      await queryClient.refetchQueries({ type: "active" });
    });
    await user.click(within(dialog).getByRole("button", { name: "Kill" }));

    // Nothing is sent yet: the dialog asks about the one job still running, saying why.
    const revised = await screen.findByRole("alertdialog", {
      name: "Kill this job?",
    });
    expect(revised).toHaveAccessibleDescription(
      "first run has already stopped, so it is left out. second run will stop and cannot be resumed.",
    );
    expect(kills).toEqual([]);

    await user.click(within(revised).getByRole("button", { name: "Kill" }));
    await waitFor(() => {
      expect(kills).toEqual(["24068242"]);
    });
  });

  it("sends nothing and says why when every job the dialog asked about has stopped", async () => {
    let rows = [firstRun];
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: rows, totalTasks: rows.length }),
      ),
    );
    const kills = recordKills();
    const user = userEvent.setup();
    const { queryClient } = renderBrowser();

    await screen.findByRole("checkbox", { name: "Select row 24069866" });
    await user.click(jobRow("24069866"));
    await user.click(screen.getByRole("button", { name: "Kill (1 selected)" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Kill this job?",
    });

    rows = [{ ...firstRun, status: "failed" }];
    await act(async () => {
      await queryClient.refetchQueries({ type: "active" });
    });
    await user.click(within(dialog).getByRole("button", { name: "Kill" }));

    expect(
      await screen.findByText(
        "first run has already stopped, so nothing was killed.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    await settleBackgroundWork();
    expect(kills).toEqual([]);
  });

  it("sends nothing when the confirmation is cancelled", async () => {
    serveJobs([firstRun]);
    const kills = recordKills();
    const user = userEvent.setup();
    renderBrowser();

    await screen.findByRole("checkbox", { name: "Select row 24069866" });
    await user.click(jobRow("24069866"));
    await user.click(screen.getByRole("button", { name: "Kill (1 selected)" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Kill this job?",
    });
    expect(dialog).toHaveAccessibleDescription(
      "first run will stop and cannot be resumed.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(kills).toEqual([]);
  });

  it("reports a kill the job service refused, with its reason", async () => {
    serveJobs([firstRun]);
    server.use(
      http.post(killUrl, () =>
        HttpResponse.json({ success: false, message: "Job already completed" }),
      ),
    );
    const user = userEvent.setup();
    renderBrowser();

    await screen.findByRole("checkbox", { name: "Select row 24069866" });
    await user.click(jobRow("24069866"));
    await user.click(screen.getByRole("button", { name: "Kill (1 selected)" }));
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Kill this job?" }),
      ).getByRole("button", { name: "Kill" }),
    );

    expect(
      await screen.findByText(
        "Failed to kill Job 24069866: Job already completed",
      ),
    ).toBeInTheDocument();
  });

  it("Kill says why it cannot run for a completed job", async () => {
    serveJobs([finished]);
    const kills = recordKills();
    const user = userEvent.setup();
    renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24060001" }),
    );
    const kill = screen.getByRole("button", { name: "Kill" });
    expect(kill).toHaveAttribute("aria-disabled", "true");
    expect(kill).toHaveAccessibleDescription(
      "Only queued or running jobs can be killed",
    );

    await user.click(kill);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(kills).toEqual([]);
  });

  it("each list change still clears the selection", async () => {
    serveJobs([firstRun, secondRun]);
    const user = userEvent.setup();
    renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24069866" }),
    );
    expect(checkedRows()).toEqual(["Select row 24069866"]);
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    await user.click(
      within(await screen.findByRole("listbox", { name: "Filters" })).getByRole(
        "option",
        { name: /^Service/ },
      ),
    );
    await user.click(
      within(screen.getByRole("listbox", { name: "Service values" })).getByRole(
        "option",
        { name: /Genome Assembly/ },
      ),
    );
    await waitFor(() => {
      expect(checkedRows()).toEqual([]);
    });
    await user.keyboard("{Escape}");

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24068242" }),
    );
    expect(checkedRows()).toEqual(["Select row 24068242"]);
    await user.click(screen.getByRole("button", { name: "All dates" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("combobox"),
    );
    await user.click(await screen.findByRole("option", { name: "Before" }));
    await user.click(
      document.querySelector(
        `button[data-day="${toLocalDateParam(new Date())}"]`,
      ) as HTMLElement,
    );
    await waitFor(() => {
      expect(new URL(window.location.href).searchParams.has("to")).toBe(true);
    });
    expect(checkedRows()).toEqual([]);
  });

  it("counts only the selected jobs the search still shows", async () => {
    serveJobs([firstRun, secondRun]);
    const kills = recordKills();
    const user = userEvent.setup();
    renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24069866" }),
    );
    await user.click(rowCheckbox("24068242"));
    expect(
      screen.getByRole("button", { name: "Kill (2 selected)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    // Focused directly: in jsdom every rect is empty, so a press on the box
    // also lands on the detail panel's resize handle, which takes the focus.
    const search = screen.getByRole("searchbox", { name: "Search jobs" });
    act(() => {
      search.focus();
    });
    await user.keyboard("first run");
    await waitFor(() => {
      expect(screen.queryByText("second run")).toBeNull();
    });

    expect(
      screen.getByRole("button", { name: "Kill (1 selected)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Deselect all rows on this page" }),
    ).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Kill (1 selected)" }));
    await user.click(
      within(
        await screen.findByRole("alertdialog", { name: "Kill this job?" }),
      ).getByRole("button", { name: "Kill" }),
    );
    await waitFor(() => {
      expect(kills).toEqual(["24069866"]);
    });
  });

  it("selects the page from the header checkbox, and the footer clears it", async () => {
    serveJobs([firstRun, secondRun, finished]);
    const user = userEvent.setup();
    renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 24069866" }),
    );
    const header = screen.getByRole("checkbox", {
      name: "Select all rows on this page",
    });
    expect(header).toHaveAttribute("aria-checked", "mixed");

    await user.click(header);
    expect(checkedRows()).toHaveLength(3);
    expect(screen.getByText("3 selected")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Deselect all rows on this page" }),
    ).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(checkedRows()).toEqual([]);
    expect(screen.queryByText(/^\d+ selected$/)).toBeNull();
  });

  it("moves, extends, clears, selects all and toggles from the keyboard", async () => {
    serveJobs([firstRun, secondRun, finished]);
    const user = userEvent.setup();
    renderBrowser();

    await screen.findByRole("checkbox", { name: "Select row 24069866" });
    await user.click(jobRow("24069866"));
    screen.getByRole("region", { name: "Jobs list" }).focus();

    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(checkedRows()).toEqual([
      "Select row 24069866",
      "Select row 24068242",
    ]);
    expect(jobRow("24068242")).toHaveAttribute("data-active", "true");

    await user.keyboard("{Escape}");
    expect(checkedRows()).toEqual([]);

    await user.keyboard("{Control>}a{/Control}");
    expect(checkedRows()).toHaveLength(3);

    // Space toggles the cursor row, which Shift+ArrowDown left on the second job.
    await user.keyboard(" ");
    expect(checkedRows()).toEqual([
      "Select row 24069866",
      "Select row 24060001",
    ]);

    await user.keyboard("{ArrowDown}");
    expect(checkedRows()).toEqual(["Select row 24060001"]);
  });
});

describe("JobsBrowser page layout", () => {
  const second = {
    ...job,
    id: "9000002",
    parameters: { output_file: "another assembly" },
  };

  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job, second], totalTasks: 2 }),
      ),
    );
  });

  it("titles the page in its header card and opens the details panel on its empty state", async () => {
    renderBrowser();

    expect(
      screen.getByRole("heading", { level: 1, name: "Jobs" }),
    ).toBeInTheDocument();
    await screen.findByText("my assembly");
    const panel = screen.getByRole("complementary", { name: "Details" });
    expect(
      within(panel).getByText("Select a job to view details"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument();
  });

  it("keeps its toolbar on one line, the search flexing to share the row, so the open panel never moves the rows", async () => {
    renderBrowser();
    await screen.findByText("my assembly");
    const search = screen.getByRole("searchbox", { name: "Search jobs" });
    expect(search.closest("[class*='flex-nowrap']")).not.toBeNull();
    expect(search.parentElement).toHaveClass(
      "min-w-24",
      "flex-1",
      "max-w-64",
      "@xs:min-w-36",
      "@4xl:max-w-96",
    );
  });

  it("folds Archived into More filters under 24rem (the menu itself: jobs-toolbar.test.tsx)", async () => {
    renderBrowser();
    await screen.findByText("my assembly");
    const archived = screen.getByRole("switch", { name: "Archived" });
    expect(archived.closest(".\\@sm\\:flex")).toHaveClass("hidden");
    expect(screen.getByRole("button", { name: "More filters" })).toHaveClass(
      "@sm:hidden",
    );
  });

  it("says how many jobs are selected, and the toggle closes and reopens the panel", async () => {
    const user = userEvent.setup();
    renderBrowser();

    await user.click(
      await screen.findByRole("checkbox", { name: "Select row 9000001" }),
    );
    await user.click(screen.getByRole("checkbox", { name: "Select row 9000002" }));
    expect(
      within(screen.getByRole("complementary", { name: "Details" })).getByText(
        "2 jobs selected",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hide details panel" }));
    expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
    // The rail stays: its tiles still act on the selection.
    expect(
      screen.getByRole("group", { name: "Actions" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(
      within(screen.getByRole("complementary", { name: "Details" })).getByText(
        "2 jobs selected",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the toolbar, the table and the footer in the card when the list fails", async () => {
    server.use(http.post(listUrl, outage));
    renderBrowser();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(outageMessage)).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "Search jobs" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Jobs list" })).getByText(
        "Results could not be loaded.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
  });

  it("keeps half the row for the table beside the open panel", async () => {
    // A 1,200px group, where the panel's 680px maximum is over half: the main panel's 50%
    // minimum, not the panel's maximum, stops a separator pressed to the start.
    resizeResizableGroups(600);
    renderBrowser();
    await screen.findByText("my assembly");
    pressOnSeparator("Home");
    expect(panelShares()).toStrictEqual(["50", "50"]);
  });

  it("opens at the split the user saved", async () => {
    renderBrowser({
      jobsPanelLayout: { [jobsPanelIds.main]: 70, [jobsPanelIds.details]: 30 },
    });
    await screen.findByText("my assembly");

    expect(panelShares()).toStrictEqual(["70", "30"]);
  });

  it("draws its rows at the grids' shared density: compact by default, comfortable once picked on another grid", async () => {
    const rowHeight = () =>
      screen
        .getByRole("region", { name: "Jobs list" })
        .style.getPropertyValue("--grid-row-h");
    const { unmount } = renderBrowser();
    await screen.findByText("my assembly");
    expect(rowHeight()).toBe("26px");
    unmount();

    renderBrowser({ gridDensity: "comfortable" });
    await screen.findByText("my assembly");
    expect(rowHeight()).toBe("32px");
  });
});

describe("JobsBrowser on a phone (below md)", () => {
  const second = {
    ...job,
    id: "9000002",
    parameters: { output_file: "another assembly" },
  };
  const details = () => screen.queryByRole("complementary", { name: "Details" });
  const stackedPanel = () =>
    document.querySelector('[data-panel][id="jobs-details-stacked"]');

  /**
   * A window whose below-`md` query changes mid-test, as a tablet rotated across `md` does (an
   * iPad mini is 744px wide in portrait). Returns the setter, which tells the listeners.
   */
  function stubCrossingViewport(stacked: boolean) {
    let matches = stacked;
    const listeners = new Set<() => void>();
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        get matches() {
          return query.includes("max-width") && matches;
        },
        media: query,
        addEventListener: (_type: string, listener: () => void) => {
          listeners.add(listener);
        },
        removeEventListener: (_type: string, listener: () => void) => {
          listeners.delete(listener);
        },
      })),
    );
    return (next: boolean) => {
      act(() => {
        matches = next;
        for (const listener of listeners) listener();
      });
    };
  }

  beforeEach(() => {
    // Every query matches, the below-`md` one too: the shell stacks the panel under the list.
    stubMatchMedia(true);
    history.replaceState(null, "", "/jobs");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job, second], totalTasks: 2 }),
      ),
    );
  });

  it("stacks the details panel under the list and starts it closed; a selection opens it and clearing the selection closes it", async () => {
    const user = userEvent.setup();
    renderBrowser();
    await screen.findByText("my assembly");

    expect(
      document.querySelector<HTMLElement>("[data-group]")?.style.flexDirection,
    ).toBe("column");
    expect(
      document.querySelector('[data-panel][id="jobs-details-stacked"]'),
    ).not.toBeNull();
    expect(details()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select row 9000001" }));
    expect(details()).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument();

    // Escape in the list clears the selection, which closes the panel again.
    screen.getByRole("region", { name: "Jobs list" }).focus();
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("checkbox", { name: "Select row 9000001" }),
    ).not.toBeChecked();
    expect(details()).toBeNull();
  });

  it("still opens the empty state from the toggle, which closes it again", async () => {
    const user = userEvent.setup();
    renderBrowser();
    await screen.findByText("my assembly");

    await user.click(screen.getByRole("button", { name: "Show details panel" }));
    const panel = screen.getByRole("complementary", { name: "Details" });
    expect(
      within(panel).getByText("Select a job to view details"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide details panel" }));
    expect(details()).toBeNull();
  });

  it("shows the stacked panel open when the window narrows past md with a job selected", async () => {
    const setStacked = stubCrossingViewport(false);
    const user = userEvent.setup();
    renderBrowser();
    await screen.findByText("my assembly");
    await user.click(screen.getByRole("checkbox", { name: "Select row 9000001" }));
    expect(stackedPanel()).toBeNull();

    setStacked(true);
    expect(stackedPanel()).not.toBeNull();
    expect(details()).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide details panel" }),
    ).toBeInTheDocument();
  });

  it("shows the stacked panel closed when the selection was cleared while the window was wide", async () => {
    const setStacked = stubCrossingViewport(true);
    const user = userEvent.setup();
    renderBrowser();
    await screen.findByText("my assembly");
    const checkbox = screen.getByRole("checkbox", { name: "Select row 9000001" });
    await user.click(checkbox);
    expect(details()).toBeInTheDocument();

    setStacked(false);
    screen.getByRole("region", { name: "Jobs list" }).focus();
    await user.keyboard("{Escape}");
    expect(checkbox).not.toBeChecked();

    setStacked(true);
    expect(stackedPanel()).not.toBeNull();
    expect(details()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Show details panel" }),
    ).toBeInTheDocument();
  });

  it("never saves the stacked split over the side-by-side one", async () => {
    const cookieSpy = vi.spyOn(document, "cookie", "set");
    const user = userEvent.setup();
    renderBrowser();
    await screen.findByText("my assembly");
    await user.click(screen.getByRole("checkbox", { name: "Select row 9000001" }));
    expect(details()).toBeInTheDocument();
    const opened = panelShares();

    // The stacked split is fixed: a separator key moves nothing and writes no layout.
    for (const key of ["ArrowUp", "ArrowDown", "Home", "End"]) {
      pressOnSeparator(key);
      expect(panelShares()).toStrictEqual(opened);
    }
    expect(
      cookieSpy.mock.calls.some(([value]) =>
        value.startsWith("dxkb-jobs-panel-layout="),
      ),
    ).toBe(false);
    cookieSpy.mockRestore();
  });
});

describe("JobsBrowser for screen readers (plan §8.1, §8.5)", () => {
  const second = {
    ...job,
    id: "9000002",
    parameters: { output_file: "another assembly" },
  };

  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  const liveRegion = () => document.querySelector('span[aria-live="polite"]');

  it("describes the list by its keys and places each row in the whole list, the header being row 1", async () => {
    // Page 2 at 200 a page: the rows are the list's 201st and 202nd.
    history.replaceState(null, "", "/jobs?page=2");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job, second], totalTasks: 402 }),
      ),
    );

    renderBrowser();
    await screen.findByText("my assembly");

    const region = screen.getByRole("region", { name: "Jobs list" });
    expect(region).toHaveAccessibleDescription(
      "Arrow keys move, Space selects, Enter opens",
    );
    const table = within(region).getByRole("table");
    expect(table).toHaveAttribute("aria-rowcount", "403");
    const [header, ...rows] = within(table).getAllByRole("row");
    expect(header).toHaveAttribute("aria-rowindex", "1");
    expect(rows.map((row) => row.getAttribute("aria-rowindex"))).toEqual([
      "202",
      "203",
    ]);
    expect(within(rows[0]).getByText("my assembly")).toBeInTheDocument();
  });

  it("gives the rows standing in for the next page no place in the list and the footer no range, until that page arrives", async () => {
    // Page 2 of 401 holds rows 201 and 202 of the list; page 3 holds only the 401st.
    history.replaceState(null, "", "/jobs?page=2");
    let release: () => void = () => undefined;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        const { offset } = (await request.json()) as { offset: number };
        if (offset >= 400) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return HttpResponse.json({ jobs: [job, second], totalTasks: 401 });
      }),
    );

    renderBrowser();
    await screen.findByText("my assembly");
    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "402");

    // Page 3's read is held: page 2's two rows stand in, but they are not rows 402 and 403, so
    // they carry no place and the table no count, and the footer adds no page-3 range to them.
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("Refreshing results…");
    });
    const table = screen.getByRole("table");
    expect(table).not.toHaveAttribute("aria-rowcount");
    expect(
      within(table)
        .getAllByRole("row")
        .some((row) => row.hasAttribute("aria-rowindex")),
    ).toBe(false);
    expect(screen.getByText("another assembly")).toBeInTheDocument();
    expect(screen.getByText("Loading jobs…")).toBeInTheDocument();
    expect(screen.queryByText(/^Showing /)).toBeNull();
    expect(screen.getByRole("button", { name: "Next page" })).toBeInTheDocument();

    // Page 3 arrives: its one row is the list's 401st, row 402 after the header.
    act(() => {
      release();
    });
    await waitFor(() => {
      expect(screen.getByText("my assembly").closest("tr")).toHaveAttribute(
        "aria-rowindex",
        "402",
      );
    });
    expect(screen.queryByText("another assembly")).toBeNull();
    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "402");
    expect(screen.getByText("Showing 401-401 of 401 jobs")).toBeInTheDocument();
  });

  it("leaves the count and the indices out while the list loads and when it is empty, and keeps the hint", async () => {
    let release: () => void = () => undefined;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({ jobs: [], totalTasks: 0 });
      }),
    );
    const unindexed = () => {
      const table = screen.getByRole("table");
      expect(table).not.toHaveAttribute("aria-rowcount");
      expect(
        within(table)
          .getAllByRole("row")
          .some((row) => row.hasAttribute("aria-rowindex")),
      ).toBe(false);
    };

    renderBrowser();
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("Loading results…");
    });
    unindexed();
    expect(
      screen.getByRole("region", { name: "Jobs list" }),
    ).toHaveAccessibleDescription("Arrow keys move, Space selects, Enter opens");

    // The read answers with no jobs: the empty row stands in.
    act(() => {
      release();
    });
    await screen.findAllByText("No jobs found");
    unindexed();
  });

  it("redraws a row whose place in the list moved though its job did not, as on a page change before the next page arrives", async () => {
    let release: () => void = () => undefined;
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, async ({ request }) => {
        const { offset } = (await request.json()) as { offset: number };
        if (offset > 0) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return HttpResponse.json({ jobs: [job, second], totalTasks: 402 });
      }),
    );

    renderBrowser();
    const row = (await screen.findByText("my assembly")).closest("tr");
    expect(row).toHaveAttribute("aria-rowindex", "2");

    // Page 2's read is held: page 1's rows (the same job objects, in the same places) stand in,
    // without a place in the list, since they are not at page 2's offset.
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => {
      expect(screen.getByText("my assembly").closest("tr")).not.toHaveAttribute(
        "aria-rowindex",
      );
    });
    expect(screen.getByText("my assembly").closest("tr")).toBe(row);
    expect(screen.getByText("Loading jobs…")).toBeInTheDocument();

    // Page 2 arrives: its rows take their places.
    act(() => {
      release();
    });
    await waitFor(() => {
      expect(screen.getByText("my assembly").closest("tr")).toHaveAttribute(
        "aria-rowindex",
        "202",
      );
    });
    expect(screen.getByText("Showing 201-202 of 402 jobs")).toBeInTheDocument();
  });

  it("announces a new read and its count when a status chip or the page changes it, and nothing on a poll", async () => {
    const answers: (() => Promise<Response>)[] = [];
    const bodies: { statuses?: string[]; offset?: number }[] = [];
    server.use(
      http.post(summaryUrl, () =>
        HttpResponse.json({
          taskSummary: { failed: 3, completed: 1 },
          appSummary: { GenomeAssembly2: 4 },
        }),
      ),
      http.post(listUrl, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        const answer = answers.shift();
        return answer
          ? answer()
          : HttpResponse.json({ jobs: [job], totalTasks: 450 });
      }),
    );

    const { queryClient } = renderBrowser();
    expect(liveRegion()).toHaveTextContent("Loading results…");
    await screen.findByText("my assembly");
    expect(liveRegion()).toHaveTextContent("450 results");

    // A chip reads the failed jobs: the rows on screen are the old read's until it answers.
    let release: () => void = () => undefined;
    answers.push(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return HttpResponse.json({
        jobs: [{ ...job, status: "failed" }],
        totalTasks: 3,
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "3 failed" }));
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("Refreshing results…");
    });
    act(() => {
      release();
    });
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("3 results");
    });

    // A poll that brings the same list leaves the text alone.
    const reads = bodies.length;
    await act(async () => {
      await queryClient.refetchQueries({ type: "active" });
    });
    expect(bodies.length).toBeGreaterThan(reads);
    expect(liveRegion()).toHaveTextContent("3 results");

    // The next page is a new read as well.
    await userEvent.click(screen.getByRole("button", { name: "3 failed" }));
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("450 results");
    });
    answers.push(async () => {
      await delay(50);
      return HttpResponse.json({ jobs: [second], totalTasks: 450 });
    });
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("Refreshing results…");
    });
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("450 results");
    });
    expect(bodies.at(-1)).toEqual(expect.objectContaining({ offset: 200 }));
  });

  it("announces the matches on this page while a search narrows it, and the list's count without one", async () => {
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () =>
        HttpResponse.json({ jobs: [job, second], totalTasks: 25 }),
      ),
    );

    renderBrowser();
    await screen.findByText("my assembly");
    expect(liveRegion()).toHaveTextContent("25 results");

    const search = screen.getByRole("searchbox", { name: "Search jobs" });
    act(() => {
      search.focus();
    });
    await userEvent.keyboard("another");
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("1 result on this page");
    });
    expect(screen.queryByText("my assembly")).toBeNull();

    await userEvent.keyboard("xyz");
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("0 results on this page");
    });

    await userEvent.clear(search);
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("25 results");
    });
  });

  it("leaves the outage to the alert, and says when it retries", async () => {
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
    expect(liveRegion()).toBeEmptyDOMElement();

    failing = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent("Retrying…");
    });
  });
});

describe("JobsBrowser empty and failed lists under a filter", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/jobs");
  });

  it("says the filters matched nothing in the table and the footer alike", async () => {
    history.replaceState(null, "", "/jobs?status=queued");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () => HttpResponse.json({ jobs: [], totalTasks: 0 })),
    );

    renderBrowser();

    await waitFor(() => {
      expect(screen.getAllByText("No jobs match your filters")).toHaveLength(2);
    });
    expect(screen.queryByText("No jobs found")).toBeNull();
  });

  it("says so too when the search hides every row of the loaded page", async () => {
    history.replaceState(null, "", "/jobs?q=no-such-job");
    server.use(
      http.post(summaryUrl, okSummary),
      http.post(listUrl, () => HttpResponse.json({ jobs: [job], totalTasks: 60 })),
    );

    renderBrowser();

    await waitFor(() => {
      expect(screen.getAllByText("No jobs match your filters")).toHaveLength(2);
    });
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.queryByText("my assembly")).toBeNull();
  });

  it("says the results could not be loaded, not that the filters matched nothing, when the list fails under a status filter and a search", async () => {
    history.replaceState(null, "", "/jobs?status=failed&q=assembly");
    server.use(http.post(summaryUrl, okSummary), http.post(listUrl, outage));

    renderBrowser();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(outageMessage)).toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Jobs list" });
    expect(
      within(region).getByText("Results could not be loaded."),
    ).toBeInTheDocument();
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/No jobs/)).toBeNull();
    // The filter is on: its chip is pressed.
    expect(
      await screen.findByRole("button", { name: "0 failed" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
