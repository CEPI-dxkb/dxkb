import { sortItems } from "@/lib/services/workspace/sort-items";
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
