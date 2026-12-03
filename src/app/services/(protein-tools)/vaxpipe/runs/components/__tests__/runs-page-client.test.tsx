import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { vaxpipeRunsKey } from "@/hooks/services/vaxpipe/use-vaxpipe-runs";
import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";
import { server } from "@/test-helpers/msw-server";
import { nextRefetchInterval } from "@/test-helpers/react";

import { formatClockTime } from "../run-page-utils";
import { RunsPageClient } from "../runs-page-client";
import { listItem, runsUrl } from "./runs-test-data";

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return {
    queryClient,
    user: userEvent.setup(),
    ...render(<RunsPageClient />, { wrapper: Wrapper }),
  };
}

type Answer =
  | { runs: VaxpipeRunListItem[]; hasMore?: boolean }
  | Response;

/** Answers the list read with each answer in turn, repeating the last; counts reads. */
function serveRuns(...answers: Answer[]) {
  const counter = { calls: 0 };
  server.use(
    http.get(runsUrl, () => {
      const answer = answers[Math.min(counter.calls, answers.length - 1)];
      counter.calls += 1;
      if (answer instanceof Response) return answer;
      return HttpResponse.json({ runs: answer.runs, hasMore: answer.hasMore ?? false });
    }),
  );
  return counter;
}

function failure(status: number, error: string) {
  return HttpResponse.json({ error, code: "upstream" }, { status });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("RunsPageClient — loading", () => {
  it("shows skeleton rows, not an empty state, until the list arrives", async () => {
    server.use(
      http.get(runsUrl, async () => {
        await delay("infinite");
        return HttpResponse.json({ runs: [], hasMore: false });
      }),
    );
    renderPage();

    expect(await screen.findByText("Loading your runs…")).toBeInTheDocument();
    expect(
      document.querySelectorAll("[data-slot='skeleton']").length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/No Vaxpipe runs yet/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("RunsPageClient — a list of runs", () => {
  it("shows a row per run with its state, sample link, created time, duration and id", async () => {
    serveRuns({
      runs: [
        listItem({
          id: "sub_done",
          sample: "sample-done",
          state: "COMPLETED",
          createdAt: "2026-12-02T10:00:00Z",
          completedAt: "2026-12-02T10:07:00Z",
        }),
        listItem({
          id: "sub_bad",
          sample: "sample-bad",
          state: "FAILED",
          createdAt: "2026-12-01T09:00:00Z",
          completedAt: "2026-12-01T09:01:05Z",
        }),
      ],
    });
    renderPage();

    const done = await screen.findByRole("row", { name: /sample-done/ });
    expect(within(done).getByText("Completed")).toBeInTheDocument();
    expect(within(done).getByText("7m 0s")).toBeInTheDocument();
    expect(within(done).getByText("sub_done")).toBeInTheDocument();
    const bad = screen.getByRole("row", { name: /sample-bad/ });
    expect(within(bad).getByText("Failed")).toBeInTheDocument();
    expect(within(bad).getByText("1m 5s")).toBeInTheDocument();
    expect(screen.queryByText(/No Vaxpipe runs yet/)).toBeNull();
  });

  it("links every sample to its run page, as a link rather than a button", async () => {
    serveRuns({
      runs: [
        listItem({ id: "sub_a", sample: "sample-a" }),
        listItem({ id: "sub_b", sample: "sample-b" }),
      ],
    });
    renderPage();

    expect(await screen.findByRole("link", { name: "sample-a (sub_a)" })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs/sub_a",
    );
    expect(screen.getByRole("link", { name: "sample-b (sub_b)" })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs/sub_b",
    );
    expect(screen.queryByRole("button", { name: "sample-a" })).toBeNull();
  });

  it("does not say there are no runs when the page is empty but GoWe has more", async () => {
    serveRuns({ runs: [], hasMore: true });
    renderPage();

    expect(
      await screen.findByText(/None of the newest runs GoWe returned are yours/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/No Vaxpipe runs yet/)).toBeNull();
  });

  it("lists the runs in the order the route sent them", async () => {
    serveRuns({
      runs: [
        listItem({ id: "sub_1", sample: "zeta", createdAt: "2026-12-02T10:00:00Z" }),
        listItem({ id: "sub_2", sample: "alpha", createdAt: "2026-12-01T10:00:00Z" }),
      ],
    });
    renderPage();

    await screen.findByRole("link", { name: "zeta (sub_1)" });
    const samples = screen
      .getAllByRole("link", { name: /^(zeta|alpha) \(sub_\d\)$/ })
      .map((link) => link.textContent);
    expect(samples).toEqual(["zeta", "alpha"]);
  });

  it("links to a new run from the toolbar and has a title", async () => {
    serveRuns({ runs: [listItem()] });
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Vaxpipe runs" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New run" })).toHaveAttribute(
      "href",
      "/services/vaxpipe",
    );
  });

  it("says when the list was last updated and refreshes on demand", async () => {
    const counter = serveRuns({ runs: [listItem()] });
    const { queryClient, user } = renderPage();
    await screen.findByRole("link", { name: "sample-a (sub_a)" });
    const updatedAt = queryClient.getQueryState(vaxpipeRunsKey)?.dataUpdatedAt ?? 0;

    expect(screen.getByText(`Last updated ${formatClockTime(updatedAt)}`)).toBeInTheDocument();
    expect(counter.calls).toBe(1);

    await user.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => {
      expect(counter.calls).toBe(2);
    });
  });

  it("says the list is cut short only when the route says so", async () => {
    serveRuns({
      runs: [listItem({ id: "sub_1" }), listItem({ id: "sub_2", sample: "b" })],
      hasMore: true,
    });
    renderPage();

    expect(await screen.findByText("Showing the newest 2 runs")).toBeInTheDocument();
  });

  it("shows no caption for a complete list", async () => {
    serveRuns({ runs: [listItem()], hasMore: false });
    renderPage();

    await screen.findByRole("link", { name: "sample-a (sub_a)" });
    expect(screen.queryByText(/Showing the newest/)).toBeNull();
  });
});

describe("RunsPageClient — active runs", () => {
  it("ticks an active run's duration with 'so far' and polls while it is going", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(new Date("2026-12-02T10:01:05Z"));
    serveRuns({
      runs: [
        listItem({
          id: "sub_live",
          sample: "live",
          state: "RUNNING",
          createdAt: "2026-12-02T10:00:00Z",
          completedAt: null,
        }),
      ],
    });
    const { queryClient } = renderPage();

    expect(await screen.findByText("1m 5s so far")).toBeInTheDocument();
    expect(nextRefetchInterval(queryClient, vaxpipeRunsKey)).toBe(30_000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(await screen.findByText("1m 7s so far")).toBeInTheDocument();
  });

  it("starts no clock when every run is over", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    serveRuns({
      runs: [
        listItem({ id: "sub_a" }),
        listItem({ id: "sub_b", sample: "b", state: "CANCELLED" }),
      ],
    });
    const { queryClient } = renderPage();

    await screen.findByRole("link", { name: "sample-a (sub_a)" });
    expect(vi.getTimerCount()).toBe(0);
    expect(nextRefetchInterval(queryClient, vaxpipeRunsKey)).toBe(false);
  });
});

describe("RunsPageClient — no runs", () => {
  it("says there are none yet, and offers the Vaxpipe page, only once the read succeeded", async () => {
    serveRuns({ runs: [] });
    renderPage();

    expect(
      await screen.findByText(
        "No Vaxpipe runs yet — start one on the Vaxpipe page",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: "New run" })).toHaveAttribute(
      "href",
      "/services/vaxpipe",
    );
  });
});

describe("RunsPageClient — errors", () => {
  it("shows the real error and a Retry, never the empty state, when the first read fails", async () => {
    serveRuns(
      failure(502, "GoWe answered 502: bad gateway"),
      { runs: [listItem()] },
    );
    const { user } = renderPage();

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("GoWe answered 502: bad gateway"),
    ).toBeInTheDocument();
    expect(
      within(alert).getByRole("heading", { name: "Could not load your Vaxpipe runs" }),
    ).toBeInTheDocument();
    expect(alert).toHaveClass("text-destructive");
    expect(screen.queryByText(/No Vaxpipe runs yet/)).toBeNull();

    await user.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("link", { name: "sample-a (sub_a)" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the last list on screen through a failed refresh and clears the alert once a read succeeds", async () => {
    serveRuns(
      { runs: [listItem()] },
      failure(504, "GoWe did not respond within 30 s."),
      { runs: [listItem()] },
    );
    const { queryClient, user } = renderPage();
    await screen.findByRole("link", { name: "sample-a (sub_a)" });
    const updatedAt = queryClient.getQueryState(vaxpipeRunsKey)?.dataUpdatedAt ?? 0;

    await act(() => queryClient.refetchQueries({ queryKey: vaxpipeRunsKey }));

    const note = await screen.findByText(/The last update failed/);
    expect(note).toHaveTextContent(
      `The last update failed — showing the last known list from ${formatClockTime(updatedAt)}.`,
    );
    expect(note).not.toHaveTextContent("Retrying automatically");
    expect(screen.getByText("GoWe did not respond within 30 s.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "sample-a (sub_a)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.queryByText(/The last update failed/)).toBeNull();
    });
    expect(screen.getByRole("link", { name: "sample-a (sub_a)" })).toBeInTheDocument();
  });

  it("says it keeps retrying while an active run is on the list", async () => {
    serveRuns(
      { runs: [listItem({ state: "RUNNING", completedAt: null })] },
      failure(500, "GoWe answered 500: database is locked"),
    );
    const { queryClient } = renderPage();
    await screen.findByRole("link", { name: "sample-a (sub_a)" });

    await act(() => queryClient.refetchQueries({ queryKey: vaxpipeRunsKey }));

    expect(
      await screen.findByText(/The last update failed/),
    ).toHaveTextContent("Retrying automatically.");
  });
});
