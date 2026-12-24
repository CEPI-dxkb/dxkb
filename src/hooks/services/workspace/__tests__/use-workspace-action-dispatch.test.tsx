import { renderHook, act, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler } from "@/test-helpers/jsonrpc";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { createQueryClientHarness } from "@/test-helpers/react";
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceApiError, type WorkspaceItem } from "@/lib/services/workspace/domain";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { useWorkspaceActionDispatch } from "@/hooks/services/workspace/use-workspace-action-dispatch";
import { msaViewerHref } from "@/lib/msa/viewer-url";
import { msaFeatureGroupPrefill } from "@/lib/forms/(protein-tools)/msa-snp-analysis/msa-feature-group-prefill";

function makeWrapper(repo: InMemoryWorkspaceRepository) {
  const { queryClient } = createQueryClientHarness();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <WorkspaceRepositoryProvider value={{ authenticated: repo, public: repo }}>
          {children}
        </WorkspaceRepositoryProvider>
      </QueryClientProvider>
    );
  };
}

const { mockDispatch, mockPush, mockRerunJob } = vi.hoisted(() => ({
  mockDispatch: vi.fn(),
  mockPush: vi.fn(),
  mockRerunJob: vi.fn(),
}));
vi.mock("@/lib/rerun-utility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rerun-utility")>()),
  rerunJob: mockRerunJob,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
vi.mock("@/contexts/workspace-dialog-context", () => ({
  useWorkspaceDialog: () => ({ dispatch: mockDispatch }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

const makeItem = (
  overrides: Partial<WorkspaceItem>,
): WorkspaceItem =>
  ({
    id: "test-id",
    name: "file.txt",
    path: "/user@bvbrc/home/file.txt",
    type: "contigs",
    createdAt: "2025-01-01T00:00:00Z",
    linkReference: "",
    ownerId: "user@bvbrc",
    size: 100,
    permissions: { user: "rw", global: "n" },
    timestamp: 0,
    ...overrides,
  });

describe("useWorkspaceActionDispatch", () => {
  function createDefaultOptions() {
    return {
      currentUser: "user@bvbrc",
      myWorkspaceRoot: "/user@bvbrc/home",
      queryClient: createQueryClientHarness().queryClient,
      items: [] as WorkspaceItem[],
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      name: "OPEN_DELETE for delete action",
      action: "delete" as const,
      selection: [
        makeItem({
          name: "toDelete.txt",
          path: "/user@bvbrc/home/toDelete.txt",
        }),
      ],
      expected: (selection: unknown[]) => ({
        type: "OPEN_DELETE",
        items: selection,
      }),
    },
    {
      name: "OPEN_COPY with mode copy for copy action",
      action: "copy" as const,
      selection: [makeItem({ name: "toCopy.txt" })],
      expected: (selection: unknown[]) => ({
        type: "OPEN_COPY",
        items: selection,
        mode: "copy",
      }),
    },
    {
      name: "OPEN_COPY with mode move for move action",
      action: "move" as const,
      selection: [makeItem({ name: "toMove.txt" })],
      expected: (selection: unknown[]) => ({
        type: "OPEN_COPY",
        items: selection,
        mode: "move",
      }),
    },
    {
      name: "OPEN_EDIT_TYPE for editType action with valid item",
      action: "editType" as const,
      selection: [
        makeItem({
          name: "data.csv",
          path: "/user@bvbrc/home/data.csv",
          type: "csv",
        }),
      ],
      expected: (selection: unknown[]) => ({
        type: "OPEN_EDIT_TYPE",
        item: selection[0],
      }),
    },
    {
      name: "OPEN_SHARE for share action with one workspace",
      action: "share" as const,
      selection: [
        makeItem({ name: "Project", path: "/user@bvbrc/Project", type: "folder" }),
      ],
      expected: (selection: unknown[]) => ({
        type: "OPEN_SHARE",
        item: selection[0],
      }),
    },
  ])("dispatches $name", ({ action, selection, expected }) => {
    const options = createDefaultOptions();

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction(action, selection);
    });

    expect(mockDispatch).toHaveBeenCalledWith(expected(selection));
  });

  it("does not dispatch for editType when selection[0] has no path", () => {
    const options = createDefaultOptions();
    const item = makeItem({ name: "nopath.txt", path: "" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("editType", [item]);
    });

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("does not dispatch share for more than one item", () => {
    const options = createDefaultOptions();
    const first = makeItem({ name: "A", path: "/user@bvbrc/A", type: "folder" });
    const second = makeItem({ name: "B", path: "/user@bvbrc/B", type: "folder" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("share", [first, second]);
    });

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  describe("favorite action", () => {
    const favoritesFile = "/user@bvbrc/home/.preferences/favorites.json";
    const folderItem = makeItem({
      name: "myFolder",
      path: "/user@bvbrc/home/myFolder",
      type: "folder",
    });

    /** A workspace with no favorites file or .preferences folder yet. */
    function serveEmptyHome() {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.get": () => workspaceObjectNotFound(),
        "Workspace.create": [],
      });
      server.use(handler);
      return calls;
    }

    function renderFavorite() {
      // The root the browser passes is the workspace username, not a path.
      const options = { ...createDefaultOptions(), myWorkspaceRoot: "user@bvbrc" };
      const invalidate = vi.spyOn(options.queryClient, "invalidateQueries");
      const rendered = renderHook(
        () => useWorkspaceActionDispatch(options as never),
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );
      return { ...rendered, invalidate };
    }

    it("writes the folder into the favorites file, refreshes the list and says so", async () => {
      const calls = serveEmptyHome();
      const { result, invalidate } = renderFavorite();

      act(() => {
        result.current.handleAction("favorite", [folderItem]);
      });

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith("Added to favorites", {
          description: "/user@bvbrc/home/myFolder",
        });
      });
      const write = calls.find(
        (call) =>
          call.method === "Workspace.create" &&
          JSON.stringify(call.params).includes(favoritesFile),
      );
      expect(write?.params).toEqual([
        {
          objects: [
            [
              favoritesFile,
              "json",
              {},
              JSON.stringify({ folders: ["/user@bvbrc/home/myFolder"] }, null, 2),
            ],
          ],
          overwrite: 1,
        },
      ]);
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: workspaceQueryKeys.favorites("user@bvbrc"),
      });
    });

    it("shows the workspace's reason and writes nothing when favorites cannot be read", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        // The proxy route's own failure body, not the upstream JSON-RPC error.
        "Workspace.get": () =>
          HttpResponse.json(
            {
              error: "BV-BRC API error: 500 Internal Server Error",
              apiResponse: { code: -32603, message: "Workspace is busy" },
            },
            { status: 500 },
          ),
        "Workspace.create": [],
      });
      server.use(handler);
      const { result, invalidate } = renderFavorite();

      act(() => {
        result.current.handleAction("favorite", [folderItem]);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "Couldn't update favorites, nothing was changed: Workspace is busy",
        );
      });
      expect(calls.some((call) => call.method === "Workspace.create")).toBe(false);
      expect(toast.success).not.toHaveBeenCalled();
      expect(invalidate).not.toHaveBeenCalled();
    });

    it("shows the workspace's own reason when writing the favorites file fails", async () => {
      const { handler } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.get": () => workspaceObjectNotFound(),
        "Workspace.create": () =>
          HttpResponse.json(
            {
              error: "BV-BRC API error: 500 Internal Server Error",
              apiResponse: { code: -32603, message: "_ERROR_Workspace is busy_ERROR_" },
            },
            { status: 500 },
          ),
      });
      server.use(handler);
      const { result } = renderFavorite();

      act(() => {
        result.current.handleAction("favorite", [folderItem]);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Workspace is busy");
      });
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  it("skips favorite action for non-folder items", async () => {
    const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
      "Workspace.get": [],
      "Workspace.create": [],
    });
    server.use(handler);

    const options = createDefaultOptions();
    const fileItem = makeItem({ name: "file.txt", path: "/user@bvbrc/home/file.txt", type: "contigs" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("favorite", [fileItem]);
    });

    await settleBackgroundWork();
    expect(calls).toEqual([]);
  });

  it("shows error toast when all selected items are forbidden download types", async () => {
    const { toast } = await import("sonner");

    const options = createDefaultOptions();
    const forbiddenItem = makeItem({ name: "genomes", path: "/user@bvbrc/home/genomes", type: "genome_group" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("download", [forbiddenItem]);
    });

    expect(toast.error).toHaveBeenCalledWith(
      "Nothing to download for this selection.",
      expect.objectContaining({
        description: expect.stringContaining("not downloadable") as string,
      }),
    );
  });

  it("triggers download mutation for single downloadable file", async () => {
    const fileItem = makeItem({ name: "data.txt", path: "/user@bvbrc/home/data.txt", type: "txt" });
    const options = createDefaultOptions();
    options.items = [fileItem];
    const repo = new InMemoryWorkspaceRepository({
      downloadUrls: { [fileItem.path]: ["https://example.com/download/file.txt"] },
    });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(repo) },
    );

    act(() => {
      result.current.handleAction("download", [fileItem]);
    });

    await waitFor(() => {
      const call = repo.calls.find((c) => c.method === "getDownloadUrls");
      expect(call).toEqual({ method: "getDownloadUrls", paths: [fileItem.path] });
    });
  });

  describe("a single file download", () => {
    const fileItem = makeItem({
      name: "reads.fastq",
      path: "/user@bvbrc/home/reads.fastq",
      type: "reads",
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    /** The links the browser was asked to follow, as the user's downloads. */
    function captureDownloads() {
      const downloads: { href: string; download: string }[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
        function (this: HTMLAnchorElement) {
          downloads.push({ href: this.href, download: this.download });
        },
      );
      return downloads;
    }

    function renderDispatch(repo: InMemoryWorkspaceRepository) {
      const options = createDefaultOptions();
      options.items = [fileItem];
      return renderHook(
        () => useWorkspaceActionDispatch(options as never),
        { wrapper: makeWrapper(repo) },
      );
    }

    it("downloads the returned URL under the file's own name", async () => {
      const downloads = captureDownloads();
      const repo = new InMemoryWorkspaceRepository({
        downloadUrls: {
          [fileItem.path]: ["https://shock.test/node/abc?download"],
        },
      });
      const { result } = renderDispatch(repo);

      act(() => {
        result.current.handleAction("download", [fileItem]);
      });

      await waitFor(() => {
        expect(downloads).toEqual([
          {
            href: "https://shock.test/node/abc?download",
            download: "reads.fastq",
          },
        ]);
      });
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("starts no download when the backend returns no URL for the file", async () => {
      const downloads = captureDownloads();
      const repo = new InMemoryWorkspaceRepository({
        downloadUrls: { [fileItem.path]: [] },
      });
      const { result } = renderDispatch(repo);

      act(() => {
        result.current.handleAction("download", [fileItem]);
      });

      await waitFor(() => {
        expect(result.current.isDownloading).toBe(false);
        expect(repo.calls).toContainEqual({
          method: "getDownloadUrls",
          paths: [fileItem.path],
        });
      });
      expect(downloads).toEqual([]);
    });

    it("shows the backend's own message when the download URL cannot be fetched", async () => {
      const downloads = captureDownloads();
      const repo = new InMemoryWorkspaceRepository({
        errors: {
          getDownloadUrls: new Error(
            "Workspace service did not respond within 30 s",
          ),
        },
      });
      const { result } = renderDispatch(repo);

      act(() => {
        result.current.handleAction("download", [fileItem]);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "Workspace service did not respond within 30 s",
        );
      });
      expect(downloads).toEqual([]);
    });

    it("shows the workspace's own reason when the proxy labels the failure a bare HTTP 500", async () => {
      captureDownloads();
      const repo = new InMemoryWorkspaceRepository({
        errors: {
          getDownloadUrls: new WorkspaceApiError(
            "BV-BRC API error: 500 Internal Server Error",
            "Workspace.get_download_url",
            { message: "_ERROR_Object not found_ERROR_" },
          ),
        },
      });
      const { result } = renderDispatch(repo);

      act(() => {
        result.current.handleAction("download", [fileItem]);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Object not found");
      });
    });
  });

  it("opens 3D viewer in new tab for viewer3d action", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const options = createDefaultOptions();
    const pdbItem = makeItem({ name: "model.pdb", path: "/user@bvbrc/home/model.pdb", type: "pdb" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("viewer3d", [pdbItem]);
    });

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("/viewer/structure/"),
      "_blank",
      "noopener,noreferrer",
    );
    openSpy.mockRestore();
  });

  it("does not open viewer3d when selection has no path", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const options = createDefaultOptions();
    const item = makeItem({ name: "model.pdb", path: "", type: "pdb" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("viewer3d", [item]);
    });

    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });

  it("opens the MSA viewer in a new tab for the msaViewer action", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const options = createDefaultOptions();
    const alignment = makeItem({
      name: "aln.afa",
      path: "/user@bvbrc/home/My Jobs/.msa1/msa1.afa",
      type: "aligned_protein_fasta",
    });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("msaViewer", [alignment]);
    });

    expect(openSpy).toHaveBeenCalledWith(
      msaViewerHref(alignment.path),
      "_blank",
      "noopener,noreferrer",
    );
    expect(openSpy.mock.calls[0]?.[0]).toBe(
      "/viewer/msa/user@bvbrc/home/My%20Jobs/.msa1/msa1.afa",
    );
    openSpy.mockRestore();
  });

  it("does not open the MSA viewer when the selection has no path", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const options = createDefaultOptions();
    const item = makeItem({
      name: "aln.afa",
      path: "",
      type: "aligned_protein_fasta",
    });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("msaViewer", [item]);
    });

    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });

  describe("msaService action", () => {
    const group = makeItem({
      name: "HA features",
      path: "/user@bvbrc/home/Feature Groups/HA features",
      type: "feature_group",
    });

    function runMsa(item: WorkspaceItem) {
      const options = {
        ...createDefaultOptions(),
        defaultJobFolder: "/user@bvbrc/home/Out",
      };
      const { result } = renderHook(
        () => useWorkspaceActionDispatch(options as never),
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );
      act(() => {
        result.current.handleAction("msaService", [item]);
      });
    }

    it("opens the MSA service with the group and the default job folder", () => {
      mockRerunJob.mockReturnValue({ status: "opened" });
      runMsa(group);
      expect(mockRerunJob).toHaveBeenCalledWith(
        msaFeatureGroupPrefill(group.path, "/user@bvbrc/home/Out"),
        "MSA",
      );
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("says why when the service tab cannot open", () => {
      mockRerunJob.mockReturnValue({
        status: "blockedPopup",
        message: "Allow pop-ups",
      });
      runMsa(group);
      expect(toast.error).toHaveBeenCalledWith("Allow pop-ups");
    });

    it.each<[string, Partial<WorkspaceItem>]>([
      ["a genome group", { type: "genome_group" }],
      ["a group with no path", { path: "" }],
    ])("opens nothing for %s", (_, override) => {
      runMsa({ ...group, ...override });
      expect(mockRerunJob).not.toHaveBeenCalled();
    });
  });

  describe("view action", () => {
    const groupItem = makeItem({
      name: "Brucella Group",
      path: "/user@bvbrc/home/Genome Groups/Brucella Group",
      type: "genome_group",
    });

    function serveGroup(response: () => Response) {
      const requested: string[][] = [];
      server.use(
        http.post("/api/services/workspace", async ({ request }) => {
          const body = (await request.json()) as {
            params: [{ objects: string[] }];
          };
          requested.push(body.params[0].objects);
          return response();
        }),
      );
      return requested;
    }

    function renderDispatch() {
      return renderHook(
        () => useWorkspaceActionDispatch(createDefaultOptions() as never),
        { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
      );
    }

    it("opens the Genomes table scoped to the group's members", async () => {
      const requested = serveGroup(() =>
        HttpResponse.json({
          result: [
            [
              [
                "metadata",
                JSON.stringify({ id_list: { genome_id: ["29461.10", "1218315.3"] } }),
              ],
            ],
          ],
        }),
      );
      const { result } = renderDispatch();

      act(() => {
        result.current.handleAction("view", [groupItem]);
      });

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith(
          "/genome?rql=in(genome_id,(29461.10,1218315.3))",
        );
      });
      expect(requested).toEqual([[groupItem.path]]);
      expect(result.current.isViewingGroup).toBe(false);
    });

    it("shows a toast instead of navigating for an empty group", async () => {
      serveGroup(() =>
        HttpResponse.json({
          result: [[["metadata", JSON.stringify({ id_list: { genome_id: [] } })]]],
        }),
      );
      const { result } = renderDispatch();

      act(() => {
        result.current.handleAction("view", [groupItem]);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "This genome group has no genomes.",
        );
      });
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("shows the workspace error when the group cannot be read", async () => {
      serveGroup(() =>
        HttpResponse.json(
          { error: { message: "_ERROR_Object not found_ERROR_" } },
          { status: 500 },
        ),
      );
      const { result } = renderDispatch();

      act(() => {
        result.current.handleAction("view", [groupItem]);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Object not found");
      });
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("ignores a selection that is not a genome group", () => {
      const requested = serveGroup(() => HttpResponse.json({}));
      const { result } = renderDispatch();

      act(() => {
        result.current.handleAction("view", [makeItem({ type: "feature_group" })]);
      });

      expect(requested).toEqual([]);
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  it("ignores unknown action ids", () => {
    const options = createDefaultOptions();
    const selection = [makeItem({})];
    const repo = new InMemoryWorkspaceRepository();

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(repo) },
    );

    act(() => {
      result.current.handleAction("unknownAction", selection);
    });

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(repo.calls.some((c) => c.method === "getDownloadUrls")).toBe(false);
  });

  it("download: folder item dispatches OPEN_DOWNLOAD_OPTIONS", () => {
    const options = createDefaultOptions();
    const folderItem = makeItem({ name: "myFolder", path: "/user@bvbrc/home/myFolder", type: "folder" });
    options.items = [folderItem];

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("download", [folderItem]);
    });

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "OPEN_DOWNLOAD_OPTIONS",
        defaultName: "myFolder",
      }),
    );
  });

  it("download: multiple items dispatches OPEN_DOWNLOAD_OPTIONS", () => {
    const options = createDefaultOptions();
    const items = [
      makeItem({ name: "a.txt", path: "/user@bvbrc/home/a.txt" }),
      makeItem({ name: "b.txt", path: "/user@bvbrc/home/b.txt" }),
    ];
    options.items = items;

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("download", items);
    });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: "OPEN_DOWNLOAD_OPTIONS",
      paths: ["/user@bvbrc/home/a.txt", "/user@bvbrc/home/b.txt"],
      defaultName: "archive",
    });
  });

  it("download: job_result item uses name without leading dot", () => {
    const options = createDefaultOptions();
    const jobItem = makeItem({ name: ".assembly_results", path: "/user@bvbrc/home/.assembly_results", type: "job_result" });
    options.items = [jobItem];

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("download", [jobItem]);
    });

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "OPEN_DOWNLOAD_OPTIONS",
        defaultName: "assembly_results",
      }),
    );
  });

  it("download: dot-folder with sibling job_result uses sibling name", () => {
    const options = createDefaultOptions();
    const dotFolder = makeItem({ name: ".hidden", path: "/user@bvbrc/home/.hidden", type: "folder" });
    const sibling = makeItem({ name: "hidden", path: "/user@bvbrc/home/hidden", type: "job_result" });
    options.items = [dotFolder, sibling];

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("download", [dotFolder]);
    });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: "OPEN_DOWNLOAD_OPTIONS",
      paths: ["/user@bvbrc/home/.hidden", "/user@bvbrc/home/hidden"],
      defaultName: "hidden",
    });
  });

  it("download: dot-folder without a sibling job_result drops the dot from its own name", () => {
    const options = createDefaultOptions();
    const dotFolder = makeItem({ name: ".hidden", path: "/user@bvbrc/home/.hidden", type: "folder" });
    options.items = [dotFolder];

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("download", [dotFolder]);
    });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: "OPEN_DOWNLOAD_OPTIONS",
      paths: ["/user@bvbrc/home/.hidden"],
      defaultName: "hidden",
    });
  });

  it("favorite: skips when currentUser is empty", async () => {
    const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
      "Workspace.get": [],
      "Workspace.create": [],
    });
    server.use(handler);

    const options = createDefaultOptions();
    options.currentUser = "";
    const folderItem = makeItem({ name: "myFolder", path: "/user@bvbrc/home/myFolder", type: "folder" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("favorite", [folderItem]);
    });

    await settleBackgroundWork();
    expect(calls).toEqual([]);
  });

  it("favorite: skips when myWorkspaceRoot is empty", async () => {
    const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
      "Workspace.get": [],
      "Workspace.create": [],
    });
    server.use(handler);

    const options = createDefaultOptions();
    options.myWorkspaceRoot = "";
    const folderItem = makeItem({ name: "myFolder", path: "/user@bvbrc/home/myFolder", type: "folder" });

    const { result } = renderHook(
      () => useWorkspaceActionDispatch(options as never),
      { wrapper: makeWrapper(new InMemoryWorkspaceRepository()) },
    );

    act(() => {
      result.current.handleAction("favorite", [folderItem]);
    });

    await settleBackgroundWork();
    expect(calls).toEqual([]);
  });
});
