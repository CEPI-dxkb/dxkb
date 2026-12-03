import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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

/** The page's own ticker: the call with the 10 s interval and a page-level `active` flag. */
function pageTickerCalls() {
  return vi
    .mocked(useNow)
    .mock.calls.filter(
      ([, intervalMs]) => intervalMs === 10_000,
    );
}

beforeEach(() => {
  vi.mocked(useNow).mockClear();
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

    expect(pageTickerCalls()).toContainEqual([
      true,
      10_000,
      Date.parse(completedAt) + deliveryWindowMs,
    ]);
  });

  it("has no deadline for a run that is still going", async () => {
    server.use(http.get(runUrl, () => HttpResponse.json(snapshot())));
    renderPage();
    await screen.findByRole("list", { name: "Workflow steps" });

    const calls = pageTickerCalls();
    expect(calls.length).toBeGreaterThan(0);
    for (const [active, , stopAt] of calls) {
      expect(active).toBe(false);
      expect(stopAt).toBeUndefined();
    }
  });
});
