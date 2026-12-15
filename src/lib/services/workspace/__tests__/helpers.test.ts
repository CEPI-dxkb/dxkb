import {
  parseWorkspaceGetSingle,
  normalizeWsPath,
  formatDate,
  formatFileSize,
  formatOwner,
  getDotPathRelative,
  hasWriteAccess,
  canEditWorkspaceItem,
  formatMemberCount,
  sortItems,
  dedupeKeepOrder,
  getJobResultDotPath,
  getSiblingJobResultPathForDotFolder,
  expandDownloadPaths,
  isValidWorkspaceObjectType,
  validateWorkspaceObjectTypes,
  getFolderPathsFromItems,
  getNonEmptyFolderPaths,
  ensureDestinationWriteAccess,
  namedObjectConfirmation,
  ownerAvatarTone,
  ownerDisplayName,
} from "@/lib/services/workspace/helpers";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

function makeItem(overrides: Partial<WorkspaceItem>): WorkspaceItem {
  return {
    id: "id-1",
    path: "/user/home/test",
    name: "test",
    type: "contigs",
    createdAt: "2024-01-01T00:00:00Z",
    ownerId: "user@test.com",
    size: 100,
    permissions: { user: "o", global: "r" },
    timestamp: Date.parse("2024-01-01T00:00:00Z"),
    ...overrides,
  };
}

describe("normalizeWsPath", () => {
  it("adds leading slash", () => {
    expect(normalizeWsPath("user/home")).toBe("/user/home");
  });

  it("removes trailing slash", () => {
    expect(normalizeWsPath("/user/home/")).toBe("/user/home");
  });

  it("collapses double slashes", () => {
    expect(normalizeWsPath("/user//home///file")).toBe("/user/home/file");
  });

  it("handles null-ish values", () => {
    expect(normalizeWsPath(null)).toBe("");
    expect(normalizeWsPath(undefined)).toBe("");
  });

  it("handles whitespace-only input", () => {
    expect(normalizeWsPath("   ")).toBe("");
  });
});

describe("formatDate", () => {
  it("returns empty string for empty input", () => {
    expect(formatDate("")).toBe("");
  });

  it("matches toLocaleDateString output for a fixed ISO string", () => {
    const iso = "2024-06-15T14:30:00Z";
    expect(formatDate(iso)).toBe(
      new Date(iso).toLocaleDateString("en-US", {
        month: "numeric",
        day: "numeric",
        year: "2-digit",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }),
    );
  });

  it('returns "Invalid Date" for an unparseable string', () => {
    expect(formatDate("not a date")).toBe("Invalid Date");
  });
});

describe("formatFileSize", () => {
  it.each([
    ["bytes", 512, "512 B"],
    ["kilobytes", 2048, "2.0 KB"],
    ["megabytes", 5 * 1024 * 1024, "5.0 MB"],
    ["gigabytes", 2 * 1024 * 1024 * 1024, "2.0 GB"],
    ["terabytes", 2 * 1024 * 1024 * 1024 * 1024, "2.00 TB"],
  ])("formats %s", (_label, size, expected) => {
    expect(formatFileSize(size)).toBe(expected);
  });

  it("returns empty string for 0", () => {
    expect(formatFileSize(0)).toBe("");
  });

  it("returns '0 B' for 0 when showZero is true", () => {
    expect(formatFileSize(0, { showZero: true })).toBe("0 B");
  });
});

describe("hasWriteAccess", () => {
  it("returns true for owner permission (o)", () => {
    const item = makeItem({ permissions: { user: "o", global: "r" } });
    expect(hasWriteAccess(item)).toBe(true);
  });

  it("returns false for read-only permission", () => {
    const item = makeItem({ permissions: { user: "r", global: "r" } });
    expect(hasWriteAccess(item)).toBe(false);
  });

  it("returns true when global permission grants write", () => {
    const item = makeItem({ permissions: { user: "r", global: "w" } });
    expect(hasWriteAccess(item)).toBe(true);
  });
});

describe("canEditWorkspaceItem", () => {
  it.each(["o", "a", "w"])("lets the user edit with their own %s permission", (user) => {
    expect(canEditWorkspaceItem(makeItem({ permissions: { user } }))).toBe(true);
  });

  it("ignores a global write permission and refuses a read-only user", () => {
    expect(
      canEditWorkspaceItem(makeItem({ permissions: { user: "r", global: "w" } })),
    ).toBe(false);
    expect(canEditWorkspaceItem(makeItem({ permissions: undefined }))).toBe(false);
  });
});

describe("formatMemberCount", () => {
  it.each([
    [0, "—"],
    [1, "Only me"],
    [3, "3 members"],
    [1234, "1,234 members"],
  ])("formats %d as %s", (count, text) => {
    expect(formatMemberCount(count)).toBe(text);
  });
});

describe("sortItems", () => {
  const folder = makeItem({ name: "zFolder", type: "folder", size: 0, timestamp: 100 });
  const jobResult = makeItem({ name: "aJob", type: "job_result", size: 0, timestamp: 200 });
  const fileA = makeItem({ name: "alpha.txt", type: "contigs", size: 500, timestamp: 300 });
  const fileB = makeItem({ name: "beta.txt", type: "reads", size: 100, timestamp: 150 });

  it("sorts names case-insensitively with natural numbers, upper before lower, text before digits", () => {
    const names = ["file10", "file2", "beta", "Alpha", "alpha", "1386.5", "Beta"];
    const sorted = sortItems(
      names.map((name) => makeItem({ name, type: "contigs" })),
      { field: "name", direction: "asc" },
    );
    expect(sorted.map((i) => i.name)).toEqual([
      "Alpha",
      "alpha",
      "Beta",
      "beta",
      "file2",
      "file10",
      "1386.5",
    ]);
  });

  it("treats job_result as folder-like (sorted before files)", () => {
    const sorted = sortItems([fileA, jobResult, folder], { field: "name", direction: "asc" });
    expect(sorted[0].type).toMatch(/folder|job_result/);
    expect(sorted[1].type).toMatch(/folder|job_result/);
    expect(sorted[2].name).toBe("alpha.txt");
  });

  it("sorts by name descending", () => {
    const sorted = sortItems([fileA, fileB], { field: "name", direction: "desc" });
    expect(sorted[0].name).toBe("beta.txt");
    expect(sorted[1].name).toBe("alpha.txt");
  });

  it("sorts by size", () => {
    const sorted = sortItems([fileA, fileB], { field: "size", direction: "asc" });
    expect(sorted[0].name).toBe("beta.txt");
    expect(sorted[1].name).toBe("alpha.txt");
  });

  it("sorts by createdAt (timestamp)", () => {
    const sorted = sortItems([fileA, fileB], { field: "createdAt", direction: "asc" });
    expect(sorted[0].name).toBe("beta.txt");
    expect(sorted[1].name).toBe("alpha.txt");
  });

  it("sorts by the Type column's plain names, not the backend ids", () => {
    const items = [
      makeItem({ name: "hits.afa", type: "aligned_protein_fasta" }),
      makeItem({ name: "draft.fasta", type: "contigs" }),
      makeItem({ name: "table.csv", type: "csv" }),
      makeItem({ name: "report.docx", type: "docx" }),
      makeItem({ name: "report.doc", type: "doc" }),
    ];

    const ascending = sortItems(items, { field: "type", direction: "asc" });
    // "Contigs", "CSV table", "Protein alignment", "Word document" (doc, then docx: the id
    // breaks the tie). By id, aligned_protein_fasta would come first.
    expect(ascending.map((item) => item.type)).toEqual([
      "contigs",
      "csv",
      "aligned_protein_fasta",
      "doc",
      "docx",
    ]);
    expect(
      sortItems(items, { field: "type", direction: "desc" }).map(
        (item) => item.type,
      ),
    ).toEqual(["docx", "doc", "aligned_protein_fasta", "csv", "contigs"]);
  });

  it("reverses text-before-digit order when direction is desc", () => {
    const textGroup = makeItem({ name: "Bacillus anthracis", type: "genome_group", size: 0, timestamp: 0 });
    const digitGroup = makeItem({ name: "1386.5504", type: "genome_group", size: 0, timestamp: 0 });
    const sorted = sortItems([textGroup, digitGroup], { field: "name", direction: "desc" });
    expect(sorted[0].name).toBe("1386.5504");
    expect(sorted[1].name).toBe("Bacillus anthracis");
  });
});

describe("dedupeKeepOrder", () => {
  it("removes duplicate paths after normalization", () => {
    const result = dedupeKeepOrder(["/user/home", "/user/home/", "/user/home"]);
    expect(result).toEqual(["/user/home"]);
  });

  it("preserves order of first occurrence", () => {
    const result = dedupeKeepOrder(["/b/path", "/a/path", "/b/path"]);
    expect(result).toEqual(["/b/path", "/a/path"]);
  });

  it("skips empty values", () => {
    const result = dedupeKeepOrder(["", "/valid", "  "]);
    expect(result).toEqual(["/valid"]);
  });
});

describe("getJobResultDotPath", () => {
  it("converts path to dot-prefixed name", () => {
    const result = getJobResultDotPath({
      path: "/user/home/folder/jobname",
      name: "jobname",
    });
    expect(result).toBe("/user/home/folder/.jobname");
  });

  it("handles trailing slashes in path", () => {
    const result = getJobResultDotPath({
      path: "/user/home/folder/jobname/",
      name: "jobname",
    });
    expect(result).toBe("/user/home/folder/.jobname");
  });

  it("uses last segment of path as fallback when name is empty", () => {
    const result = getJobResultDotPath({
      path: "/user/home/folder/myjob",
      name: "",
    });
    expect(result).toBe("/user/home/folder/.myjob");
  });
});

describe("getSiblingJobResultPathForDotFolder", () => {
  it("finds sibling job_result item", () => {
    const items = [
      makeItem({ path: "/user/home/myjob", name: "myjob", type: "job_result" }),
      makeItem({ path: "/user/home/.myjob", name: ".myjob", type: "folder" }),
    ];
    const result = getSiblingJobResultPathForDotFolder("/user/home/.myjob", items);
    expect(result).toBe("/user/home/myjob");
  });

  it("returns null if no sibling job_result found", () => {
    const items = [
      makeItem({ path: "/user/home/other", name: "other", type: "contigs" }),
    ];
    const result = getSiblingJobResultPathForDotFolder("/user/home/.myjob", items);
    expect(result).toBeNull();
  });

  it("returns null for non-dot-prefixed paths", () => {
    const items = [
      makeItem({ path: "/user/home/myjob", name: "myjob", type: "job_result" }),
    ];
    const result = getSiblingJobResultPathForDotFolder("/user/home/myjob", items);
    expect(result).toBeNull();
  });
});

describe("expandDownloadPaths", () => {
  it("adds dot paths for job_result items", () => {
    const jobItem = makeItem({
      path: "/user/home/myjob",
      name: "myjob",
      type: "job_result",
    });
    const result = expandDownloadPaths([jobItem], []);
    expect(result).toContain("/user/home/.myjob");
    expect(result).toContain("/user/home/myjob");
  });

  it("includes sibling job_result path for dot-folders", () => {
    const dotFolder = makeItem({
      path: "/user/home/.myjob",
      name: ".myjob",
      type: "folder",
    });
    const siblingJobResult = makeItem({
      path: "/user/home/myjob",
      name: "myjob",
      type: "job_result",
    });
    const allItems = [dotFolder, siblingJobResult];
    const result = expandDownloadPaths([dotFolder], allItems);
    expect(result).toContain("/user/home/.myjob");
    expect(result).toContain("/user/home/myjob");
  });

  it("deduplicates paths", () => {
    const jobItem = makeItem({
      path: "/user/home/myjob",
      name: "myjob",
      type: "job_result",
    });
    const result = expandDownloadPaths([jobItem, jobItem], []);
    const uniquePaths = new Set(result);
    expect(result.length).toBe(uniquePaths.size);
  });

  it("passes through regular files as-is", () => {
    const file = makeItem({
      path: "/user/home/data.fasta",
      name: "data.fasta",
      type: "contigs",
    });
    const result = expandDownloadPaths([file], []);
    expect(result).toEqual(["/user/home/data.fasta"]);
  });
});

describe("parseWorkspaceGetSingle", () => {
  it("parses a valid raw result into a ResolvedPathObject", () => {
    const raw = [
      [
        [
          [
            "myfile.fasta",
            "contigs",
            "/user/home/",
            "2024-01-15T00:00:00Z",
            "abc123",
            "owner@test.com",
            1024,
            {},
            {},
          ],
        ],
      ],
    ];
    const result = parseWorkspaceGetSingle(raw);
    expect(result).toEqual(
      expect.objectContaining({
        name: "myfile.fasta",
        type: "contigs",
        path: "/user/home/myfile.fasta",
        id: "abc123",
        owner_id: "owner@test.com",
        size: 1024,
      }),
    );
  });

  it("returns null when pathResults is not an array", () => {
    expect(parseWorkspaceGetSingle([null])).toBeNull();
    expect(parseWorkspaceGetSingle([undefined])).toBeNull();
  });

  it("returns null when objectsAtPath is empty", () => {
    const raw = [[
      [],
    ]];
    expect(parseWorkspaceGetSingle(raw)).toBeNull();
  });

  it("returns null when list item is not an array", () => {
    const raw = [[
      ["not-an-array"],
    ]];
    expect(parseWorkspaceGetSingle(raw)).toBeNull();
  });

  it("populates taskData and jobSysMeta for job_result type", () => {
    const taskData = { success: 1, app_id: "GenomeAssembly2" };
    const sysMeta = { elapsed_time: 120, hostname: "node1" };
    const raw = [
      [
        [
          [
            "myjob",
            "job_result",
            "/user/home/",
            "2024-01-15T00:00:00Z",
            "job-id-1",
            "owner@test.com",
            0,
            { task_data: taskData },
            sysMeta,
          ],
        ],
      ],
    ];
    const result = parseWorkspaceGetSingle(raw);
    expect(result).toEqual(
      expect.objectContaining({
        type: "job_result",
        taskData: taskData,
        jobSysMeta: sysMeta,
      }),
    );
  });

  it("collapses double slashes in path", () => {
    const raw = [
      [
        [
          [
            "file.txt",
            "txt",
            "/user//home//",
            "",
            "id1",
            "owner",
            0,
            {},
            {},
          ],
        ],
      ],
    ];
    const result = parseWorkspaceGetSingle(raw);
    expect(result).toEqual(expect.objectContaining({ path: "/user/home/file.txt" }));
  });

  it("uses pathIndex parameter to select different path results", () => {
    const raw = [
      [
        [
          [
            "file1.txt",
            "txt",
            "/user/home/",
            "",
            "id1",
            "owner",
            100,
            {},
            {},
          ],
        ],
        [
          [
            "file2.txt",
            "reads",
            "/user/data/",
            "",
            "id2",
            "owner",
            200,
            {},
            {},
          ],
        ],
      ],
    ];
    const result = parseWorkspaceGetSingle(raw, 1);
    expect(result).toEqual(expect.objectContaining({ name: "file2.txt", type: "reads" }));
  });
});

describe("isValidWorkspaceObjectType", () => {
  it("returns true for known upload types", () => {
    expect(isValidWorkspaceObjectType("contigs")).toBe(true);
    expect(isValidWorkspaceObjectType("reads")).toBe(true);
    expect(isValidWorkspaceObjectType("csv")).toBe(true);
  });

  it("returns true for other workspace object types", () => {
    expect(isValidWorkspaceObjectType("folder")).toBe(true);
    expect(isValidWorkspaceObjectType("job_result")).toBe(true);
    expect(isValidWorkspaceObjectType("genome_group")).toBe(true);
  });

  it("returns true for viewable types", () => {
    expect(isValidWorkspaceObjectType("txt")).toBe(true);
    expect(isValidWorkspaceObjectType("html")).toBe(true);
    expect(isValidWorkspaceObjectType("pdb")).toBe(true);
  });

  it("returns false for unknown types", () => {
    expect(isValidWorkspaceObjectType("nonexistent_type")).toBe(false);
    expect(isValidWorkspaceObjectType("")).toBe(false);
  });
});

describe("validateWorkspaceObjectTypes", () => {
  it("separates valid and invalid types", () => {
    const result = validateWorkspaceObjectTypes(["contigs", "fake_type", "reads"]);
    expect(result.valid).toContain("contigs");
    expect(result.valid).toContain("reads");
    expect(result.invalid).toEqual(["fake_type"]);
  });
});

describe("sortItems - additional fields", () => {
  const fileA = makeItem({ name: "alpha.txt", type: "contigs", ownerId: "zack@test.com" });
  const fileB = makeItem({ name: "beta.txt", type: "reads", ownerId: "alice@test.com" });

  it("sorts by ownerId ascending", () => {
    const sorted = sortItems([fileA, fileB], { field: "ownerId", direction: "asc" });
    expect(sorted[0].ownerId).toBe("alice@test.com");
    expect(sorted[1].ownerId).toBe("zack@test.com");
  });

  it("sorts by type ascending", () => {
    const sorted = sortItems([fileA, fileB], { field: "type", direction: "asc" });
    expect(sorted[0].type).toBe("contigs");
    expect(sorted[1].type).toBe("reads");
  });
});

describe("sortItems by Owner", () => {
  const items = [
    makeItem({ id: "zack", ownerId: "zack@bvbrc" }),
    makeItem({ id: "nina", ownerId: "nina@bvbrc" }),
    makeItem({ id: "bob", ownerId: "bob@other.com" }),
    makeItem({ id: "alice", ownerId: "alice@bvbrc" }),
    makeItem({ id: "nobody", ownerId: undefined }),
  ];
  const ids = (sorted: WorkspaceItem[]) => sorted.map((item) => item.id);

  it("sorts by the text the Owner cell shows: the signed-in user's own items read \"me\"", () => {
    expect(
      ids(sortItems(items, { field: "ownerId", direction: "asc" }, "zack@bvbrc")),
    ).toEqual(["nobody", "alice", "bob", "zack", "nina"]);
    expect(
      ids(sortItems(items, { field: "ownerId", direction: "desc" }, "zack@bvbrc")),
    ).toEqual(["nina", "zack", "bob", "alice", "nobody"]);
  });

  it("sorts by the shown name, without the @bvbrc realm, when no one is signed in", () => {
    expect(
      ids(sortItems(items, { field: "ownerId", direction: "asc" })),
    ).toEqual(["nobody", "alice", "bob", "nina", "zack"]);
  });

  it("breaks a tie between two owners shown alike on the raw id", () => {
    const realm = makeItem({ id: "realm", ownerId: "alice@bvbrc" });
    const bare = makeItem({ id: "bare", ownerId: "alice" });
    expect(
      ids(sortItems([realm, bare], { field: "ownerId", direction: "asc" })),
    ).toEqual(["bare", "realm"]);
    expect(
      ids(sortItems([bare, realm], { field: "ownerId", direction: "desc" })),
    ).toEqual(["realm", "bare"]);
  });
});

describe("ownerDisplayName", () => {
  it("reads \"me\" for the signed-in user's own items, the name without its realm otherwise", () => {
    expect(ownerDisplayName("zack@bvbrc", "zack@bvbrc")).toBe("me");
    expect(ownerDisplayName("alice@bvbrc", "zack@bvbrc")).toBe("alice");
    expect(ownerDisplayName("alice@bvbrc", undefined)).toBe("alice");
    expect(ownerDisplayName("", "zack@bvbrc")).toBe("—");
    // An empty signed-in id is no one: an item with no owner is not "me".
    expect(ownerDisplayName("", "")).toBe("—");
  });
});

describe("getFolderPathsFromItems", () => {
  it("returns paths for folder-type items", () => {
    const items = [
      makeItem({ path: "/user/home/myfolder", type: "folder" }),
      makeItem({ path: "/user/home/file.txt", type: "contigs" }),
      makeItem({ path: "/user/home/subdir", type: "directory" }),
    ];
    const result = getFolderPathsFromItems(items);
    expect(result).toEqual(["/user/home/myfolder", "/user/home/subdir"]);
  });

  it("excludes job_result and group types", () => {
    const items = [
      makeItem({ path: "/user/home/myjob", type: "job_result" }),
      makeItem({ path: "/user/home/mygroup", type: "genome_group" }),
    ];
    const result = getFolderPathsFromItems(items);
    expect(result).toHaveLength(0);
  });

  it("skips items without a path", () => {
    const items = [
      makeItem({ path: "", type: "folder" }),
    ];
    const result = getFolderPathsFromItems(items);
    expect(result).toHaveLength(0);
  });
});

describe("getNonEmptyFolderPaths", () => {
  it("returns paths of folders that have children", async () => {
    const listFolder = vi.fn()
      .mockResolvedValueOnce([makeItem({ name: "child.txt" })])
      .mockResolvedValueOnce([]);

    const result = await getNonEmptyFolderPaths(
      ["/user/home/full", "/user/home/empty"],
      listFolder,
    );
    expect(result).toEqual(["/user/home/full"]);
  });

  it("throws on abort signal", async () => {
    const controller = new AbortController();
    controller.abort();

    const listFolder = vi.fn().mockResolvedValue([]);

    await expect(
      getNonEmptyFolderPaths(["/user/home/folder"], listFolder, {
        signal: controller.signal,
      }),
    ).rejects.toThrow("Aborted");
  });

  it("rejects with AbortError when the abort lands while a listing is in flight", async () => {
    const controller = new AbortController();
    const listFolder = vi.fn().mockImplementation(() => {
      controller.abort();
      return Promise.resolve([makeItem({ name: "child.txt" })]);
    });

    await expect(
      getNonEmptyFolderPaths(["/user/home/folder"], listFolder, {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rethrows an AbortError a listing itself rejects with", async () => {
    const listFolder = vi
      .fn()
      .mockRejectedValue(new DOMException("Aborted", "AbortError"));

    await expect(
      getNonEmptyFolderPaths(["/user/home/folder"], listFolder),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("treats fetch errors as empty (does not block)", async () => {
    const listFolder = vi.fn().mockRejectedValue(new Error("Network error"));

    const result = await getNonEmptyFolderPaths(["/user/home/folder"], listFolder);
    expect(result).toEqual([]);
  });
});

describe("formatOwner", () => {
  it("strips @bvbrc suffix", () => {
    expect(formatOwner("alice@bvbrc")).toBe("alice");
  });

  it("returns owner unchanged when no @bvbrc suffix", () => {
    expect(formatOwner("bob@other.com")).toBe("bob@other.com");
  });

  it("returns em-dash for empty string", () => {
    expect(formatOwner("")).toBe("—");
  });
});

describe("ownerAvatarTone", () => {
  it.each([
    ["demo@bvbrc", "info"],
    ["alice@bvbrc", "teal"],
    ["bob@bvbrc", "violet"],
    ["bob@patricbrc.org", "success"],
  ])("%s gets the %s avatar tone", (owner, tone) => {
    expect(ownerAvatarTone(owner)).toBe(tone);
  });
});

describe("getDotPathRelative", () => {
  it("builds dot path from path and job name", () => {
    expect(
      getDotPathRelative("/user@bvbrc/home/folder/myjob", "myjob"),
    ).toBe("user@bvbrc/home/folder/.myjob");
  });

  it("handles root-level job (no parent segments)", () => {
    expect(getDotPathRelative("/myjob", "myjob")).toBe(".myjob");
  });
});

describe("ensureDestinationWriteAccess", () => {
  it("returns ok when target exists and has write access", async () => {
    const listFolder = vi.fn().mockResolvedValue([
      makeItem({ path: "/user/home/target", permissions: { user: "o", global: "n" } }),
    ]);

    const result = await ensureDestinationWriteAccess("/user/home/target", listFolder);
    expect(result).toEqual({ ok: true });
  });

  it("returns error when target exists but lacks write access", async () => {
    const listFolder = vi.fn().mockResolvedValue([
      makeItem({ path: "/user/home/target", permissions: { user: "r", global: "r" } }),
    ]);

    const result = await ensureDestinationWriteAccess("/user/home/target", listFolder);
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toContain("Access denied");
  });

  it("checks parent write access for new destinations", async () => {
    const listFolder = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        makeItem({ path: "/user/home", permissions: { user: "o", global: "n" } }),
      ]);

    const result = await ensureDestinationWriteAccess("/user/home/newfile", listFolder);
    expect(result).toEqual({ ok: true });
  });

  it("returns error when parent lacks write access for new destination", async () => {
    const listFolder = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        makeItem({ path: "/user/home", permissions: { user: "r", global: "r" } }),
      ]);

    const result = await ensureDestinationWriteAccess("/user/home/newfile", listFolder);
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toContain("Access denied");
  });

  it("returns error on fetch failure", async () => {
    const listFolder = vi.fn().mockRejectedValue(new Error("Network error"));

    const result = await ensureDestinationWriteAccess("/user/home/target", listFolder);
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toContain("Access denied");
  });
});

describe("namedObjectConfirmation", () => {
  it("names the object kind and quotes its name", () => {
    expect(namedObjectConfirmation("Created", "Genome Group", "test group 3")).toBe(
      'Created Genome Group: "test group 3"',
    );
    expect(namedObjectConfirmation("Updated", "Feature Group", "Mine")).toBe(
      'Updated Feature Group: "Mine"',
    );
  });
});
