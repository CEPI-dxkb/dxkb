import { shareBlockedReason } from "../share-rules";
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

const workspace = (over: Partial<WorkspaceItem> = {}) =>
  makeItem({
    type: "folder",
    path: "/me@bvbrc/Project",
    permissions: { user: "o", global: "n" },
    ...over,
  });

describe("shareBlockedReason", () => {
  it("allows one owned top-level workspace", () => {
    expect(shareBlockedReason([workspace()])).toBeNull();
  });

  it("allows an administrator", () => {
    expect(
      shareBlockedReason([
        workspace({ permissions: { user: "a", global: "n" } }),
      ]),
    ).toBeNull();
  });

  it("asks for a selection", () => {
    expect(shareBlockedReason([])).toBe("Select a workspace to share");
  });

  it("asks for one workspace", () => {
    expect(
      shareBlockedReason([workspace(), workspace({ path: "/me@bvbrc/Other" })]),
    ).toBe("Select one workspace");
  });

  it("refuses a file or a sub-folder", () => {
    expect(
      shareBlockedReason([workspace({ path: "/me@bvbrc/Project/sub" })]),
    ).toBe("Only a workspace can be shared");
    expect(shareBlockedReason([workspace({ type: "contigs" })])).toBe(
      "Only a workspace can be shared",
    );
  });

  it.each(["w", "r", "n"])("refuses permission %s", (user) => {
    expect(
      shareBlockedReason([workspace({ permissions: { user, global: "n" } })]),
    ).toBe("Only a workspace's owner or an administrator can share it");
  });

  it("refuses an item with no permissions", () => {
    expect(shareBlockedReason([workspace({ permissions: undefined })])).toBe(
      "Only a workspace's owner or an administrator can share it",
    );
  });
});
