import {
  diffShare,
  hasShareChanges,
  shareBlockedReason,
  splitPermissionEntries,
} from "../share-rules";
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

describe("splitPermissionEntries", () => {
  it("splits members, owner and the global tuple", () => {
    expect(
      splitPermissionEntries(
        [
          ["me@bvbrc", "o"],
          ["bob@bvbrc", "w"],
          ["amy@patricbrc.org", "r"],
          ["gone@bvbrc", "n"],
          ["global_permission", "r"],
        ],
        "me@bvbrc",
      ),
    ).toEqual({
      members: [
        { user: "bob@bvbrc", permission: "w" },
        { user: "amy@patricbrc.org", permission: "r" },
      ],
      isPublic: true,
    });
  });

  it("reads a private workspace that lists only the global tuple", () => {
    expect(
      splitPermissionEntries([["global_permission", "n"]], "me@bvbrc"),
    ).toEqual({ members: [], isPublic: false });
  });

  it("drops the owner row whatever its letter or case", () => {
    expect(
      splitPermissionEntries(
        [
          ["ME@bvbrc", "a"],
          ["global_permission", "n"],
        ],
        "me@bvbrc",
      ),
    ).toEqual({ members: [], isPublic: false });
  });
});

describe("diffShare", () => {
  it("diffs removal, change, addition and the public flag", () => {
    const saved = {
      members: [
        { user: "bob@bvbrc", permission: "w" as const },
        { user: "amy@bvbrc", permission: "r" as const },
      ],
      isPublic: false,
    };
    const draft = {
      members: [
        { user: "Bob@bvbrc", permission: "r" as const },
        { user: "cy@bvbrc", permission: "w" as const },
      ],
      isPublic: true,
    };
    expect(diffShare(saved, draft)).toEqual({
      users: [
        { user: "amy@bvbrc", permission: "n" },
        { user: "bob@bvbrc", permission: "r" },
        { user: "cy@bvbrc", permission: "w" },
      ],
      global: "r",
    });
  });

  it("changes a member's permission under the saved spelling", () => {
    expect(
      diffShare(
        { members: [{ user: "bob@bvbrc", permission: "w" }], isPublic: false },
        { members: [{ user: "bob@bvbrc", permission: "r" }], isPublic: false },
      ),
    ).toEqual({ users: [{ user: "bob@bvbrc", permission: "r" }], global: null });
  });

  it("removes a saved administrator", () => {
    expect(
      diffShare(
        { members: [{ user: "kim@bvbrc", permission: "a" }], isPublic: false },
        { members: [], isPublic: false },
      ),
    ).toEqual({ users: [{ user: "kim@bvbrc", permission: "n" }], global: null });
  });

  it("turns the public flag off", () => {
    expect(
      diffShare(
        { members: [], isPublic: true },
        { members: [], isPublic: false },
      ),
    ).toEqual({ users: [], global: "n" });
  });

  it("sends nothing for a member the dialog cannot grant administration to", () => {
    expect(
      diffShare(
        { members: [], isPublic: false },
        { members: [{ user: "kim@bvbrc", permission: "a" }], isPublic: false },
      ),
    ).toEqual({ users: [], global: null });
  });
});

describe("hasShareChanges", () => {
  it("reports no change for an untouched draft", () => {
    const draft = {
      members: [{ user: "bob@bvbrc", permission: "w" as const }],
      isPublic: false,
    };
    expect(hasShareChanges(diffShare(draft, structuredClone(draft)))).toBe(
      false,
    );
  });

  it("reports a user change or a public change", () => {
    expect(
      hasShareChanges({
        users: [{ user: "bob@bvbrc", permission: "n" }],
        global: null,
      }),
    ).toBe(true);
    expect(hasShareChanges({ users: [], global: "r" })).toBe(true);
  });
});
