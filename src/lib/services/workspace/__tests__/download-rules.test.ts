import { downloadableItems, downloadBlockedReason } from "../download-rules";
import type { WorkspaceItem } from "../domain";

const makeItem = (overrides?: Partial<WorkspaceItem>): WorkspaceItem => ({
  id: "id-1",
  path: "/user/home/data.fasta",
  name: "data.fasta",
  type: "contigs",
  size: 1024,
  createdAt: "2024-01-01",
  ownerId: "user@bvbrc",
  permissions: { user: "o", global: "n" },
  ...overrides,
});

const groupReason = "Select files, folders or job results to download";

describe("downloadableItems", () => {
  it.each([
    "genome_group",
    "feature_group",
    "experiment_group",
    "modelfolder",
    "Genome_Group",
  ])("drops a %s", (type) => {
    expect(downloadableItems([makeItem({ type })])).toEqual([]);
  });

  it.each(["contigs", "folder", "job_result"])("keeps a %s", (type) => {
    const item = makeItem({ type });
    expect(downloadableItems([item])).toEqual([item]);
  });

  it("drops an item without a path", () => {
    expect(downloadableItems([makeItem({ path: "" })])).toEqual([]);
  });

  it("keeps the downloadable items of a mixed selection, in order", () => {
    const file = makeItem({ id: "file" });
    const group = makeItem({ id: "group", type: "genome_group" });
    const folder = makeItem({ id: "folder", type: "folder" });
    expect(downloadableItems([file, group, folder])).toEqual([file, folder]);
  });
});

describe("downloadBlockedReason", () => {
  it("asks for a selection when nothing is selected", () => {
    expect(downloadBlockedReason([])).toBe("Select items to download");
  });

  it("says what to select when nothing selected can be downloaded", () => {
    expect(
      downloadBlockedReason([
        makeItem({ type: "genome_group" }),
        makeItem({ type: "modelfolder" }),
      ]),
    ).toBe(groupReason);
  });

  it("allows a selection with at least one downloadable item", () => {
    expect(
      downloadBlockedReason([makeItem({ type: "genome_group" }), makeItem()]),
    ).toBeNull();
  });
});
