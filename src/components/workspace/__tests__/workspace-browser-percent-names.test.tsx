import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { WorkspaceBrowser } from "@/components/workspace/workspace-browser";
import { WorkspacePanelProvider } from "@/contexts/workspace-panel-context";
import { jsonRpcHandler, type JsonRpcCall } from "@/test-helpers/jsonrpc";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import {
  createQueryClientHarness,
  createUiPreferencesWrapper,
} from "@/test-helpers/react";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";

vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({
    user: {
      id: "alice",
      username: "alice",
      realm: "bvbrc",
      email: "alice@example.test",
    },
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

function tuple(name: string, type: string, parent: string): unknown[] {
  return [name, type, parent, "2026-01-01T00:00:00Z", `id-${name}`, "alice@bvbrc", 0, {}, {}, "o", "n", ""];
}

/** Serves one folder at `folderPath` holding `run1`; any other object is missing, as the Workspace answers. */
function serveFolder(folderPath: string) {
  const parent = folderPath.slice(0, folderPath.lastIndexOf("/") + 1);
  const name = folderPath.slice(parent.length);
  const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
    "Workspace.get": ({ params }: JsonRpcCall) => {
      const [{ objects }] = params as [{ objects: string[] }];
      if (objects[0]?.endsWith("favorites.json")) return [];
      return objects[0] === folderPath
        ? [[[tuple(name, "folder", parent)]]]
        : workspaceObjectNotFound();
    },
    "Workspace.ls": ({ params }: JsonRpcCall) => {
      const [{ paths }] = params as [{ paths: string[] }];
      return paths[0] === folderPath
        ? [{ [folderPath]: [tuple("run1", "txt", `${folderPath}/`)] }]
        : [{}];
    },
    "Workspace.list_permissions": [{}],
  });
  server.use(handler);
  return calls;
}

/** Every path a method was sent, from its `objects` or `paths` parameter. */
function sent(calls: JsonRpcCall[], method: string): string[] {
  return calls
    .filter((call) => call.method === method)
    .flatMap((call) => {
      const [arg] = call.params as [{ objects?: string[]; paths?: string[] }];
      return arg.objects ?? arg.paths ?? [];
    });
}

function makeWrapper() {
  const { queryClient } = createQueryClientHarness();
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

function renderBrowser(mode: "home" | "shared", username: string, path: string) {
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

preloadFileTableBody();

beforeEach(() => {
  localStorage.clear();
});

describe("WorkspaceBrowser with a folder whose name holds %", () => {
  it.each([
    ["a%20b", "/alice@bvbrc/home/a%20b"],
    ["50%", "/alice@bvbrc/home/50%"],
  ])("asks the Workspace for home folder %s by its own name", async (path, folderPath) => {
    const calls = serveFolder(folderPath);

    renderBrowser("home", "alice@bvbrc", path);

    await waitFor(
      () => {
        expect(sent(calls, "Workspace.get")).toContain(folderPath);
      },
      { timeout: 5_000 },
    );
    expect(
      await screen.findByRole("row", { name: /run1/ }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(new Set(sent(calls, "Workspace.ls"))).toEqual(new Set([folderPath]));
    expect(screen.queryByText("Folder not found")).not.toBeInTheDocument();
  }, 15_000);

  it("asks the Workspace for another user's shared folder by its own name", async () => {
    const folderPath = "/bob@bvbrc/a%20b";
    const calls = serveFolder(folderPath);

    renderBrowser("shared", "bob@bvbrc", "bob@bvbrc/a%20b");

    await waitFor(
      () => {
        expect(sent(calls, "Workspace.get")).toContain(folderPath);
      },
      { timeout: 5_000 },
    );
    expect(
      await screen.findByRole("row", { name: /run1/ }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(new Set(sent(calls, "Workspace.ls"))).toEqual(new Set([folderPath]));
    expect(sent(calls, "Workspace.list_permissions")).toContain(folderPath);
  }, 15_000);
});
