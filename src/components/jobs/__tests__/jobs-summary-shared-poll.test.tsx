import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { useJobsSummary } from "@/hooks/services/jobs/use-jobs-summary";

const { mockAuth, pathname } = vi.hoisted(() => ({
  mockAuth: {
    isAuthenticated: true,
    isSessionUnverified: false,
    user: { username: "test-user" },
    status: "authed",
    signOut: vi.fn(),
  },
  pathname: { current: "/jobs" },
}));

vi.mock("@/lib/auth/provider", () => ({ useAuth: () => mockAuth }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => pathname.current,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

import { JobStatusPill } from "../job-status-pill";

// The Jobs page and the navbar pill are mounted together on /jobs. Each upstream summary is
// several AppService calls (`/task-summary` 6, `/summary` 7), so two polled keys double the cost.
function trackSummaryRequests() {
  const seen = { summary: 0, taskSummary: 0 };
  server.use(
    http.post("/api/services/app-service/jobs/summary", () => {
      seen.summary += 1;
      return HttpResponse.json({ taskSummary: { running: 2 }, appSummary: { Blast: 2 } });
    }),
    http.post("/api/services/app-service/jobs/task-summary", () => {
      seen.taskSummary += 1;
      return HttpResponse.json({ summary: { running: 2 } });
    }),
    http.get("/api/vaxpipe/submissions", () => HttpResponse.json({ runs: [], hasMore: false })),
    http.post("/api/services/app-service/jobs/enumerate-tasks-filtered", () =>
      HttpResponse.json({ jobs: [], totalTasks: 0 }),
    ),
  );
  return seen;
}

function mountPageAndPill(queryClient: QueryClient) {
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  const page = renderHook(() => useJobsSummary(false), { wrapper: Wrapper });
  render(<JobStatusPill />, { wrapper: Wrapper });
  return page;
}

describe("job pill beside the Jobs page summary", () => {
  beforeEach(() => {
    pathname.current = "/jobs";
  });

  it("reads the page's summary instead of polling a second key", async () => {
    const seen = trackSummaryRequests();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const page = mountPageAndPill(queryClient);

    await waitFor(() => {
      expect(page.result.current.isSuccess).toBe(true);
    });
    expect(await screen.findByRole("button", { name: /view job status/i })).toBeInTheDocument();
    await settleBackgroundWork();

    expect(seen).toEqual({ summary: 1, taskSummary: 0 });
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ["jobs-summary"] }).map((q) => q.queryKey),
    ).toEqual([["jobs-summary", false]]);
    // The pill is the second observer of the page's key.
    expect(queryClient.getQueryCache().find({ queryKey: ["jobs-summary", false] })?.observers).toHaveLength(2);
  });

  it("keeps the cheaper task summary on every other page", async () => {
    pathname.current = "/genome";
    const seen = trackSummaryRequests();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<JobStatusPill />, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });

    expect(await screen.findByRole("button", { name: /view job status/i })).toBeInTheDocument();
    await settleBackgroundWork();

    expect(seen).toEqual({ summary: 0, taskSummary: 1 });
  });

  it("polls once per interval for both while a job runs", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    try {
      const seen = trackSummaryRequests();
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      mountPageAndPill(queryClient);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(seen.summary).toBe(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9_000);
      });
      // 3 s interval while a job runs: the first fetch plus three more in 9 s, all on the one key.
      expect(seen.summary).toBe(4);
      expect(seen.taskSummary).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
