import {
  getWorkspaceFolderDisplayName,
  getRecentFolders,
  addRecentFolder,
} from "@/lib/recent-workspace-folders";

// Node 25+ exposes `globalThis.localStorage` as undefined without --localstorage-file, which blocks jsdom's override; stub an in-memory store.
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { const { [key]: _, ...rest } = store; store = rest; },
    clear: () => { store = {}; },
    key: (n: number) => Object.keys(store)[n] ?? null,
    get length() { return Object.keys(store).length; },
  } as Storage;
})();
vi.stubGlobal("localStorage", localStorageMock);

const storageKey = "dxkb-recent-workspace-folders:v1";

describe("getWorkspaceFolderDisplayName", () => {
  it("extracts the last segment of a path", () => {
    expect(getWorkspaceFolderDisplayName("/user@bvbrc/home/Experiments")).toBe(
      "Experiments",
    );
  });

  it("handles paths with trailing slash", () => {
    expect(getWorkspaceFolderDisplayName("/user@bvbrc/home/Experiments/")).toBe(
      "Experiments",
    );
  });

  it("handles root-level segment", () => {
    expect(getWorkspaceFolderDisplayName("home")).toBe("home");
  });

  it("handles single-segment path with leading slash", () => {
    expect(getWorkspaceFolderDisplayName("/home")).toBe("home");
  });
});

describe("getRecentFolders", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns empty array when localStorage is empty", () => {
    expect(getRecentFolders()).toEqual([]);
  });

  it("returns parsed entries from localStorage", () => {
    const entries = [
      { path: "/user@bvbrc/home/folder1", visitedAt: 1000 },
      { path: "/user@bvbrc/home/folder2", visitedAt: 2000 },
    ];
    localStorage.setItem(storageKey, JSON.stringify(entries));
    expect(getRecentFolders()).toEqual(entries);
  });

  it("filters by user prefix when provided", () => {
    const entries = [
      { path: "/alice@bvbrc/home/folder1", visitedAt: 1000 },
      { path: "/bob@bvbrc/home/folder2", visitedAt: 2000 },
    ];
    localStorage.setItem(storageKey, JSON.stringify(entries));
    expect(getRecentFolders("alice@bvbrc")).toEqual([entries[0]]);
  });

  it("handles prefix with leading slash", () => {
    const entries = [
      { path: "/alice@bvbrc/home/folder1", visitedAt: 1000 },
    ];
    localStorage.setItem(storageKey, JSON.stringify(entries));
    expect(getRecentFolders("/alice@bvbrc")).toEqual([entries[0]]);
  });

  it("returns empty array for invalid JSON", () => {
    localStorage.setItem(storageKey, "not-json");
    expect(getRecentFolders()).toEqual([]);
  });

  it("filters out malformed entries", () => {
    const raw = [
      { path: "/user@bvbrc/home/good", visitedAt: 1000 },
      { path: 123, visitedAt: 2000 },
      null,
      { path: "/user@bvbrc/home/also-good", visitedAt: 3000 },
    ];
    localStorage.setItem(storageKey, JSON.stringify(raw));
    const result = getRecentFolders();
    expect(result).toHaveLength(2);
    expect(result[0].path).toBe("/user@bvbrc/home/good");
    expect(result[1].path).toBe("/user@bvbrc/home/also-good");
  });
});

describe("addRecentFolder", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("adds a new entry to empty storage", () => {
    addRecentFolder("/user@bvbrc/home/folder1", "/user@bvbrc");
    const result = getRecentFolders();
    expect(result).toHaveLength(1);
    expect(result[0].path).toBe("/user@bvbrc/home/folder1");
  });

  it("deduplicates by moving existing entry to front", () => {
    addRecentFolder("/user@bvbrc/home/folder1", "/user@bvbrc");
    addRecentFolder("/user@bvbrc/home/folder2", "/user@bvbrc");
    addRecentFolder("/user@bvbrc/home/folder1", "/user@bvbrc");
    const result = getRecentFolders();
    expect(result).toHaveLength(2);
    expect(result[0].path).toBe("/user@bvbrc/home/folder1");
    expect(result[1].path).toBe("/user@bvbrc/home/folder2");
  });

  it("trims to maxItems per user", () => {
    for (let i = 0; i < 10; i++) {
      addRecentFolder(`/user@bvbrc/home/folder${String(i)}`, "/user@bvbrc");
    }
    const result = getRecentFolders();
    expect(result).toHaveLength(5);
    expect(result[0].path).toBe("/user@bvbrc/home/folder9");
  });

  it("preserves other users' entries when trimming", () => {
    addRecentFolder("/other@bvbrc/home/their-folder", "/other@bvbrc");
    for (let i = 0; i < 6; i++) {
      addRecentFolder(`/user@bvbrc/home/folder${String(i)}`, "/user@bvbrc");
    }
    const all = getRecentFolders();
    expect(all.some((f) => f.path === "/other@bvbrc/home/their-folder")).toBe(
      true,
    );
    expect(getRecentFolders("/user@bvbrc")).toHaveLength(5);
  });

  // On a shared browser one user's folder names must not show in another's
  // list, even when one user name begins with the other.
  it("keeps users apart when one name is a prefix of another", () => {
    addRecentFolder("/alice2/home/theirs", "/alice2");
    for (let i = 0; i < 5; i++) {
      addRecentFolder(`/alice/home/folder${String(i)}`, "/alice");
    }

    expect(getRecentFolders("/alice").map((folder) => folder.path)).toEqual([
      "/alice/home/folder4",
      "/alice/home/folder3",
      "/alice/home/folder2",
      "/alice/home/folder1",
      "/alice/home/folder0",
    ]);
    expect(getRecentFolders("/alice2").map((folder) => folder.path)).toEqual([
      "/alice2/home/theirs",
    ]);
  });
});
