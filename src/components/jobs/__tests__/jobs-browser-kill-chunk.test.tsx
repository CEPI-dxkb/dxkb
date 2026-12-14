import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { settleBackgroundWork } from "@/test-helpers/settle";

// The Kill tile while the Kill dialog's chunk is on its way, in the real Jobs browser. Every test
// takes a fresh copy of the browser (`vi.resetModules()`), so the chunk starts cold whatever ran
// before, and holds it until it releases or fails it.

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

stubResizableGeometry(800);
configure({ asyncUtilTimeout: 5_000 });

interface ChunkGate {
  promise: Promise<void>;
  release: () => void;
  fail: (error: Error) => void;
}

function heldGate(): ChunkGate {
  const gate: ChunkGate = {
    promise: Promise.resolve(),
    release: () => undefined,
    fail: () => undefined,
  };
  gate.promise = new Promise<void>((resolve, reject) => {
    gate.release = resolve;
    gate.fail = reject;
  });
  return gate;
}

const running = {
  id: "24069866",
  app: "GenomeAssembly2",
  status: "running",
  submit_time: "2026-10-19T09:55:00Z",
  owner: "test-user",
  parameters: { output_file: "first run" },
};

let killGate: ChunkGate;
let fresh: {
  browser: typeof import("../jobs-browser");
  react: typeof import("@/test-helpers/react");
};

beforeEach(async () => {
  // Every query unmatched: wide, side by side, as the rest of the Jobs tests run.
  stubMatchMedia();
  history.replaceState(null, "", "/jobs");
  server.use(
    http.get("/api/vaxpipe/submissions", () =>
      HttpResponse.json({ runs: [], hasMore: false }),
    ),
    http.post("/api/services/app-service/jobs/summary", () =>
      HttpResponse.json({
        taskSummary: { running: 1 },
        appSummary: { GenomeAssembly2: 1 },
      }),
    ),
    http.post("/api/services/app-service/jobs/enumerate-tasks-filtered", () =>
      HttpResponse.json({ jobs: [running], totalTasks: 1 }),
    ),
  );
  killGate = heldGate();
  vi.resetModules();
  vi.doMock("../kill-jobs-dialog", async (importOriginal) => {
    await killGate.promise;
    return importOriginal();
  });
  fresh = {
    browser: await import("../jobs-browser"),
    react: await import("@/test-helpers/react"),
  };
});

afterEach(async () => {
  // A test that fails while the chunk is held leaves nothing waiting: the load settles here,
  // before the next test's fresh registry, which it would otherwise land in.
  killGate.release();
  await settleBackgroundWork();
});

function renderBrowser() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Preferences = fresh.react.createUiPreferencesWrapper({});
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <Preferences>{children}</Preferences>
      </QueryClientProvider>
    );
  }
  const { JobsBrowser } = fresh.browser;
  render(<JobsBrowser />, { wrapper: Wrapper });
}

async function pressKill(user: ReturnType<typeof userEvent.setup>) {
  renderBrowser();
  await user.click(
    await screen.findByRole("checkbox", { name: "Select row 24069866" }),
  );
  const kill = screen.getByRole("button", { name: "Kill (1 selected)" });
  kill.focus();
  await user.keyboard("{Enter}");
  return kill;
}

describe("the Jobs browser's Kill tile while the Kill dialog's chunk loads", () => {
  it("spins, still enabled, until the dialog mounts", async () => {
    const user = userEvent.setup();
    const kill = await pressKill(user);

    await waitFor(() => {
      expect(kill).toHaveAttribute("aria-busy", "true");
    });
    expect(kill).not.toHaveAttribute("aria-disabled", "true");
    expect(kill).toHaveFocus();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    killGate.release();
    expect(
      await screen.findByRole("alertdialog", { name: "Kill this job?" }),
    ).toBeInTheDocument();
    expect(kill).not.toHaveAttribute("aria-busy");
  });

  it("stops spinning when the chunk fails, which opens the failure dialog instead", async () => {
    const user = userEvent.setup();
    const kill = await pressKill(user);
    await waitFor(() => {
      expect(kill).toHaveAttribute("aria-busy", "true");
    });

    killGate.fail(new Error("Failed to load chunk 456"));

    const failed = await screen.findByRole("alertdialog", {
      name: "Kill could not be opened",
    });
    expect(within(failed).getByText(/Nothing was killed\./)).toBeInTheDocument();
    expect(kill).not.toHaveAttribute("aria-busy");
  });
});
