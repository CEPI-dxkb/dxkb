import { renderHook, act } from "@testing-library/react";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { useWorkspaceNavigation } from "@/hooks/services/workspace/use-workspace-navigation";

const makeItem = (
  overrides: Partial<WorkspaceItem>,
): WorkspaceItem =>
  ({
    name: "file.txt",
    path: "/test/file.txt",
    type: "contigs",
    ...overrides,
  }) as WorkspaceItem;

describe("useWorkspaceNavigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockRouter = { push: vi.fn() };
  const mockClearSelection = vi.fn();

  const defaultProps = {
    mode: "home" as const,
    username: "testuser",
    path: "",
    router: mockRouter,
    clearSelection: mockClearSelection,
  };

  it("navigateToItem in home mode builds correct URL with username and path segments", () => {
    const item = makeItem({ name: "my-folder", type: "folder" });

    const { result } = renderHook(() =>
      useWorkspaceNavigation({ ...defaultProps, path: "documents" }),
    );

    act(() => {
      result.current.navigateToItem(item);
    });

    expect(mockRouter.push).toHaveBeenCalledWith(
      "/workspace/testuser/home/documents/my-folder",
    );
    expect(mockClearSelection).toHaveBeenCalled();
  });

  it.each([
    {
      name: "non-home mode",
      mode: "shared" as const,
      item: makeItem({
        name: "shared-folder",
        path: "/shareduser/shared-folder",
        type: "folder",
      }),
      url: "/workspace/shareduser/shared-folder",
    },
    {
      name: "public mode",
      mode: "public" as const,
      item: makeItem({
        name: "public-doc",
        path: "/shared/public-doc",
        type: "folder",
      }),
      url: "/workspace/public/shared/public-doc",
    },
  ])("navigateToItem in $name builds URL from item.path", ({ mode, item, url }) => {
    const { result } = renderHook(() =>
      useWorkspaceNavigation({
        ...defaultProps,
        mode,
      }),
    );

    act(() => {
      result.current.navigateToItem(item);
    });

    expect(mockRouter.push).toHaveBeenCalledWith(url);
    expect(mockClearSelection).toHaveBeenCalled();
  });

  it("handleItemDoubleClick navigates for folders", () => {
    const folder = makeItem({
      name: "projects",
      path: "/testuser/projects",
      type: "folder",
    });

    const { result } = renderHook(() =>
      useWorkspaceNavigation(defaultProps),
    );

    act(() => {
      result.current.handleItemDoubleClick(folder);
    });

    expect(mockRouter.push).toHaveBeenCalled();
  });

  it.each([
    "directory",
    "job_result",
    "modelfolder",
    "genome_group",
    "feature_group",
    "experiment_group",
  ])("handleItemDoubleClick opens a %s like a folder", (type) => {
    const item = makeItem({ name: "thing", path: "/testuser/thing", type });

    const { result } = renderHook(() =>
      useWorkspaceNavigation({ ...defaultProps, path: "documents" }),
    );

    act(() => {
      result.current.handleItemDoubleClick(item);
    });

    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/workspace/testuser/home/documents/thing",
    );
  });

  it("navigateToItem in home mode uses basePath instead of path when provided", () => {
    const item = makeItem({ name: "child-folder", type: "folder" });

    const { result } = renderHook(() =>
      useWorkspaceNavigation({
        ...defaultProps,
        path: "original/path",
        basePath: "override/base",
      }),
    );

    act(() => {
      result.current.navigateToItem(item);
    });

    expect(mockRouter.push).toHaveBeenCalledWith(
      "/workspace/testuser/home/override/base/child-folder",
    );
  });

  it("handleItemDoubleClick previews a file a viewer reads, without navigating", () => {
    const onPreview = vi.fn();
    const regularFile = makeItem({
      name: "data.csv",
      path: "/testuser/data.csv",
      type: "csv",
    });

    const { result } = renderHook(() =>
      useWorkspaceNavigation({ ...defaultProps, onPreview }),
    );

    act(() => {
      result.current.handleItemDoubleClick(regularFile);
    });

    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledWith(regularFile, "pointer");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockClearSelection).not.toHaveBeenCalled();
  });

  it("handleItemDoubleClick tells the preview whether Enter opened the file", () => {
    const onPreview = vi.fn();
    const regularFile = makeItem({
      name: "data.csv",
      path: "/testuser/data.csv",
      type: "csv",
    });
    const { result } = renderHook(() =>
      useWorkspaceNavigation({ ...defaultProps, onPreview }),
    );

    act(() => {
      result.current.handleItemDoubleClick(regularFile, "keyboard");
    });

    expect(onPreview).toHaveBeenCalledWith(regularFile, "keyboard");
  });

  it("handleItemDoubleClick does nothing for a file no viewer reads", () => {
    const onPreview = vi.fn();
    const binaryFile = makeItem({
      name: "reads.bam",
      path: "/testuser/reads.bam",
      type: "unspecified",
    });

    const { result } = renderHook(() =>
      useWorkspaceNavigation({ ...defaultProps, onPreview }),
    );

    act(() => {
      result.current.handleItemDoubleClick(binaryFile);
    });

    expect(onPreview).not.toHaveBeenCalled();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe("useWorkspaceNavigation identity", () => {
  it("keeps handleItemDoubleClick and navigateToItem across re-renders with equal inputs", () => {
    const router = { push: vi.fn() };
    const clearSelection = vi.fn();
    const { result, rerender } = renderHook(() =>
      useWorkspaceNavigation({
        mode: "home",
        username: "testuser",
        path: "",
        router,
        clearSelection,
      }),
    );
    const first = result.current;
    rerender();
    expect(result.current.handleItemDoubleClick).toBe(first.handleItemDoubleClick);
    expect(result.current.navigateToItem).toBe(first.navigateToItem);
  });
});
