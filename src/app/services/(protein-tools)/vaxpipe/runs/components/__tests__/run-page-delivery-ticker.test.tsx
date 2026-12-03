import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { useNow } from "@/hooks/use-now";
import { deliveryWindowMs } from "@/lib/vaxpipe/results-stage";
import { server } from "@/test-helpers/msw-server";

import { RunPageClient } from "../run-page-client";
import { deliveredSnapshot, runId, runUrl, snapshot } from "./run-test-data";

// Calls through to the real hook; the test reads the arguments the page gave it.
vi.mock("@/hooks/use-now", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-now")>();
  return { useNow: vi.fn(actual.useNow) };
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return render(<RunPageClient id={runId} />, { wrapper: Wrapper });
}

/**
 * The results-stage ticker: the one `useNow` call with the 10 s interval.
 * The header's elapsed-time ticker uses the 1 s default, and nothing else on
 * the page (the results section included) keeps a clock of its own.
 */
function stageTickerCalls() {
  return vi
    .mocked(useNow)
    .mock.calls.filter(([, intervalMs]) => intervalMs === 10_000);
}

beforeEach(() => {
  vi.mocked(useNow).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RunPageClient's delivery ticker", () => {
  it("is told to stop when the delivery window ends, so nothing keeps ticking past it", async () => {
    const completedAt = new Date(Date.now() - 60_000).toISOString();
    server.use(
      http.get(runUrl, () =>
        HttpResponse.json(
          deliveredSnapshot({ outputState: "uploading", completedAt }),
        ),
      ),
    );
    renderPage();
    await screen.findByText(
      "Run finished — uploading results to your workspace…",
    );

    // Every active 10 s call carries the deadline, so none of them can keep
    // ticking past the window. That there is one clock is pinned elsewhere: by
    // the results section's required `stage` prop (it has no clock to call)
    // and by the page regression test for a read that lands after the window.
    const active = stageTickerCalls().filter(([isActive]) => isActive);
    expect(active.length).toBeGreaterThan(0);
    for (const call of active) {
      expect(call).toEqual([
        true,
        10_000,
        Date.parse(completedAt) + deliveryWindowMs,
      ]);
    }
  });

  it("has no deadline for a run that is still going", async () => {
    server.use(http.get(runUrl, () => HttpResponse.json(snapshot())));
    renderPage();
    await screen.findByRole("list", { name: "Workflow steps" });

    const calls = stageTickerCalls();
    expect(calls.length).toBeGreaterThan(0);
    for (const [active, , stopAt] of calls) {
      expect(active).toBe(false);
      expect(stopAt).toBeUndefined();
    }
  });

  it("moves the whole page from uploading to slow as the clock passes the delivery window, then stops ticking", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-02T10:08:00Z"));
    server.use(
      http.get(runUrl, () =>
        HttpResponse.json(
          deliveredSnapshot({
            outputState: "uploading",
            completedAt: "2026-12-02T10:00:00Z",
          }),
        ),
      ),
    );
    renderPage();
    expect(
      await screen.findByText(
        "Run finished — uploading results to your workspace…",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no longer updating/)).toBeNull();

    // The window ends at 10:15; the first tick after it moves the section and
    // the page's status line together, and the poll stops too.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8 * 60_000);
    });

    expect(
      await screen.findByText(
        "Results are taking longer than expected to upload",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Finished — no longer updating/)).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts no ticker for a run whose delivery window is already over", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-02T10:30:00Z"));
    server.use(
      http.get(runUrl, () =>
        HttpResponse.json(
          deliveredSnapshot({
            outputState: "uploading",
            completedAt: "2026-12-02T10:00:00Z",
          }),
        ),
      ),
    );
    renderPage();

    expect(
      await screen.findByText(
        "Results are taking longer than expected to upload",
      ),
    ).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });
});
