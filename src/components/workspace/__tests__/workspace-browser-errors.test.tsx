import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { WorkspacePanelProvider } from "@/contexts/workspace-panel-context";
import { recentWorkspaceFoldersStorageKey } from "@/lib/recent-workspace-folders";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { createUiPreferencesWrapper } from "@/test-helpers/react";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

const signedIn = vi.hoisted(() => ({
  user: {
    id: "alice",
    username: "alice",
    realm: "bvbrc",
    email: "alice@example.test",
  },
}));

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({
    user: signedIn.user,
    status: "authed",
    isAuthenticated: true,
  }),
}));

class ResizeObserverStub {
  observe() {
    return undefined;
  }

  unobserve() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

vi.stubGlobal("ResizeObserver", ResizeObserverStub);

const timedOut =
  "The BV-BRC workspace service did not respond (connection timed out after 10 s).";

interface RpcBody {
  method: string;
  params: [{ objects?: string[]; paths?: string[] }];
}

type Answer = (body: RpcBody) => Response | Promise<Response>;

const outage: Answer = () =>
  HttpResponse.json({ error: timedOut, code: "upstream" }, { status: 504 });

function rpcResult(result: unknown): Response {
  return HttpResponse.json({ id: 1, jsonrpc: "2.0", result });
}

function tuple(name: string, type: string, parent: string): unknown[] {
  return [name, type, parent, "2026-01-01T00:00:00Z", `id-${name}`, "alice@bvbrc", 0, {}, {}, "o", "n", ""];
}

function resolvesAs(name: string, type: string, parent: string): Answer {
  return () => rpcResult([[[tuple(name, type, parent)]]]);
}

function listing(path: string, names: string[]): Answer {
  return () =>
    rpcResult([{ [path]: names.map((name) => tuple(name, "folder", `${path}/`)) }]);
}

interface ProxyAnswers {
  ls: Answer;
  get?: Answer;
}

function workspaceProxy(answers: ProxyAnswers) {
  const record = {
    methods: [] as string[],
    ensureCalls: 0,
    favoritesReads: [] as string[],
  };
  server.use(
    http.post("/api/services/workspace", async ({ request }) => {
      const body = (await request.json()) as RpcBody;
      record.methods.push(body.method);
      const objects = body.params[0].objects ?? [];
      if (body.method === "Workspace.get" && objects[0]?.endsWith("favorites.json")) {
        record.favoritesReads.push(objects[0]);
        return rpcResult([]);
      }
      if (body.method === "Workspace.ls") return answers.ls(body);
      if (body.method === "Workspace.get" && answers.get) return answers.get(body);
      if (body.method === "Workspace.list_permissions") return rpcResult([{}]);
      throw new Error(`Unexpected ${body.method}`);
    }),
    http.post("/api/auth/ensure-workspace", () => {
      record.ensureCalls += 1;
      return HttpResponse.json({ success: true, created: [], failures: {} });
    }),
  );
  return record;
}

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const UiPreferencesWrapper = createUiPreferencesWrapper();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <UiPreferencesWrapper>
        <QueryClientProvider client={queryClient}>
          <WorkspacePanelProvider>{children}</WorkspacePanelProvider>
        </QueryClientProvider>
      </UiPreferencesWrapper>
    );
  };
}

function renderBrowser(
  path: string,
  username = "alice@bvbrc",
  mode: "home" | "public" = "home",
) {
  return render(
    <WorkspaceBrowser
      mode={mode}
      username={username}
      path={path}
      workspaceGuideUrl="https://example.test/workspace-guide"
    />,
    { wrapper: makeWrapper() },
  );
}

function storedRecentPaths(): string[] {
  const raw = localStorage.getItem(recentWorkspaceFoldersStorageKey);
  return raw ? (JSON.parse(raw) as { path: string }[]).map((folder) => folder.path) : [];
}

preloadFileTableBody();

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WorkspaceBrowser during a workspace outage", () => {
  it("shows the outage for a nested folder instead of 'Folder not found'", async () => {
    const proxy = workspaceProxy({ ls: outage, get: outage });

    renderBrowser("Experiments/run1");

    const alert = await screen.findByRole("alert", {}, { timeout: 5_000 });
    expect(alert).toHaveTextContent("Couldn't load this folder");
    expect(alert).toHaveTextContent(timedOut);
    expect(screen.queryByText("Folder not found")).not.toBeInTheDocument();
    expect(screen.queryByText("This folder is empty")).not.toBeInTheDocument();
    expect(screen.queryByText(/\(0 items\)/)).not.toBeInTheDocument();
    expect(proxy.methods).toContain("Workspace.ls");
  });

  it("names the Public Workspaces root in its load error, and a folder below it 'this folder'", async () => {
    workspaceProxy({ ls: outage });

    const root = renderBrowser("", "", "public");
    expect(await screen.findByRole("alert", {}, { timeout: 5_000 })).toHaveTextContent(
      "Couldn't load Public Workspaces",
    );
    root.unmount();

    renderBrowser("bob@bvbrc/data", "bob@bvbrc", "public");
    const alert = await screen.findByRole("alert", {}, { timeout: 5_000 });
    expect(alert).toHaveTextContent("Couldn't load this folder");
    expect(alert).not.toHaveTextContent("Public Workspaces");
  });

  it("shows the error row with Retry at home, without an item count or setup writes", async () => {
    const proxy = workspaceProxy({ ls: outage });

    renderBrowser("");

    const alert = await screen.findByRole("alert", {}, { timeout: 5_000 });
    expect(alert).toHaveTextContent("Couldn't load your home folder");
    expect(alert).toHaveTextContent(timedOut);
    expect(screen.queryByText("This folder is empty")).not.toBeInTheDocument();
    expect(screen.queryByText(/\(0 items\)/)).not.toBeInTheDocument();
    // The outage keeps the card: the Alert in its strip, the table with one body row saying
    // what failed (the message is the Alert's alone), and the footer's "Results unavailable".
    const card = alert.closest("[data-grid-card]") as HTMLElement;
    expect(card).not.toBeNull();
    const table = within(card).getByRole("table");
    expect(within(table).getByText("Folder could not be loaded.")).toBeInTheDocument();
    expect(table).not.toHaveTextContent(timedOut);
    expect(within(card).getByText("Results unavailable")).toBeInTheDocument();
    expect(within(card).queryByText(/\d+ items?$/)).not.toBeInTheDocument();

    const lsCalls = () => proxy.methods.filter((method) => method === "Workspace.ls").length;
    expect(lsCalls()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(lsCalls()).toBe(2);
    });

    await settleBackgroundWork();
    expect(proxy.ensureCalls).toBe(0);
    expect(storedRecentPaths()).toEqual([]);
    expect(proxy.methods).not.toContain("Workspace.list_permissions");
  });
});

describe("WorkspaceBrowser when the folder is really missing", () => {
  it("shows 'Folder not found' when the Workspace says the object does not exist", async () => {
    workspaceProxy({ ls: listing("/alice@bvbrc/home/gone", []), get: workspaceObjectNotFound });

    renderBrowser("gone");

    expect(
      await screen.findByText("Folder not found", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Object not found!")).toBeInTheDocument();
    expect(screen.queryByText("This folder is empty")).not.toBeInTheDocument();
    expect(storedRecentPaths()).toEqual([]);
  });
});

describe("WorkspaceBrowser for a legacy @patricbrc.org user", () => {
  afterEach(() => {
    signedIn.user = {
      id: "alice",
      username: "alice",
      realm: "bvbrc",
      email: "alice@example.test",
    };
  });

  it("treats the user's own @patricbrc.org home as their own, setting up an empty one", async () => {
    signedIn.user = {
      id: "legacy",
      username: "legacy",
      realm: "patricbrc.org",
      email: "legacy@example.test",
    };
    const proxy = workspaceProxy({ ls: listing("/legacy@patricbrc.org/home", []) });

    renderBrowser("", "legacy@patricbrc.org");

    await screen.findByText("This folder is empty", {}, { timeout: 5_000 });
    await waitFor(() => {
      expect(proxy.ensureCalls).toBe(1);
    });
    await waitFor(() => {
      expect(proxy.favoritesReads).toEqual([
        "/legacy@patricbrc.org/home/.preferences/favorites.json",
      ]);
    });
  });

  it("does not treat another user's home as the signed-in user's own", async () => {
    signedIn.user = {
      // A user no earlier test signs in as: the ensure hook remembers the
      // users it already set up at module level, which would skip the request
      // whether or not the ownership check held.
      id: "legacy2",
      username: "legacy2",
      realm: "patricbrc.org",
      email: "legacy2@example.test",
    };
    const proxy = workspaceProxy({ ls: listing("/bob@patricbrc.org/home", []) });

    renderBrowser("", "bob@patricbrc.org");

    await screen.findByText("This folder is empty", {}, { timeout: 5_000 });
    await settleBackgroundWork();
    expect(proxy.ensureCalls).toBe(0);
  });
});

describe("WorkspaceBrowser recently visited folders", () => {
  it("remembers a folder once it opened", async () => {
    workspaceProxy({
      ls: listing("/alice@bvbrc/home/Experiments", ["run1"]),
      get: resolvesAs("Experiments", "folder", "/alice@bvbrc/home/"),
    });

    renderBrowser("Experiments");

    await screen.findByRole("row", { name: /run1/ }, { timeout: 5_000 });
    await waitFor(() => {
      expect(storedRecentPaths()).toEqual(["/alice@bvbrc/home/Experiments"]);
    });
  });

  it("does not remember a file path", async () => {
    workspaceProxy({
      ls: () => rpcResult([{}]),
      get: resolvesAs("sample.fasta", "contigs", "/alice@bvbrc/home/reads/"),
    });

    renderBrowser("reads/sample.fasta");

    await screen.findByText("This folder is empty", {}, { timeout: 5_000 });
    await settleBackgroundWork();
    expect(storedRecentPaths()).toEqual([]);
  });
});

describe("WorkspaceBrowser Retry keeps the error on screen", () => {
  const homePath = "/alice@bvbrc/home";
  const skeletons = () => document.querySelectorAll('[data-slot="skeleton"]');

  function failThenHold() {
    let lsCalls = 0;
    const held: { release: (answer: Answer) => void } = { release: () => undefined };
    const proxy = workspaceProxy({
      ls: (body) => {
        lsCalls += 1;
        if (lsCalls === 1) return outage(body);
        return new Promise<Response>((resolve) => {
          held.release = (answer) => {
            resolve(answer(body));
          };
        });
      },
    });
    return { proxy, held, lsCalls: () => lsCalls };
  }

  async function retryAndExpectKeptError(lsCalls: () => number, clickRefresh = false) {
    await screen.findByRole("alert", {}, { timeout: 5_000 });
    fireEvent.click(
      screen.getByRole("button", { name: clickRefresh ? /^Updated/ : "Retry" }),
    );
    await waitFor(() => {
      expect(lsCalls()).toBe(2);
    });
    const kept = await screen.findByRole("alert");
    expect(kept).toHaveTextContent("Couldn't load your home folder");
    expect(kept).toHaveTextContent(timedOut);
    expect(screen.getByRole("button", { name: /Retrying/ })).toBeDisabled();
    expect(skeletons()).toHaveLength(0);
    expect(screen.queryByText("This folder is empty")).not.toBeInTheDocument();
  }

  it("shows 'Retrying…' over the old error, then the rows", async () => {
    const { held, lsCalls } = failThenHold();
    renderBrowser("");

    await retryAndExpectKeptError(lsCalls);

    held.release(listing(homePath, ["Experiments"]));
    expect(
      await screen.findByRole("row", { name: /Experiments/ }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces the kept error with the retry's own failure", async () => {
    const { held, lsCalls } = failThenHold();
    renderBrowser("");

    await retryAndExpectKeptError(lsCalls);

    const refused =
      "Could not reach the BV-BRC workspace service: connection refused.";
    held.release(() =>
      HttpResponse.json({ error: refused, code: "upstream" }, { status: 502 }),
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(refused);
    });
    expect(screen.getByRole("alert")).not.toHaveTextContent(timedOut);
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });

  it("keeps the error the same way on the footer's Updated button", async () => {
    const { held, lsCalls } = failThenHold();
    renderBrowser("");

    await retryAndExpectKeptError(lsCalls, true);

    held.release(listing(homePath, ["Experiments"]));
    expect(
      await screen.findByRole("row", { name: /Experiments/ }, { timeout: 5_000 }),
    ).toBeInTheDocument();
  });
});

