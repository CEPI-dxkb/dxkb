import {
  buildEncodedSegmentPath,
  buildHomePath,
  buildWorkspaceBreadcrumbs,
  canWriteToCurrentDir,
  computeWorkspacePaths,
  encodeWorkspaceSegment,
  hasWorkspaceWritePermission,
  lastSegment,
  parsePathSegments,
  pathSegments,
  publicWorkspacesLabel,
  sanitizePathSegment,
  workspaceItemDestination,
  workspaceParentDestination,
  workspaceRootDestination,
  withWorkspaceRealm,
  workspaceUsername,
} from "@/lib/services/workspace/path-utils";
import { defaultRealm } from "@/lib/services/workspace/realm";

describe("computeWorkspacePaths", () => {
  it("home mode prepends /{root}/home to the relative path", () => {
    const paths = computeWorkspacePaths({
      mode: "home",
      username: "alice@bvbrc",
      path: "sub/folder",
      myWorkspaceRoot: "alice@bvbrc",
    });
    expect(paths.currentDirectoryPath).toBe("/alice@bvbrc/home/sub/folder");
    expect(paths.currentUserWorkspaceRoot).toBe("/alice@bvbrc");
  });

  it("shared mode uses the raw full path", () => {
    const paths = computeWorkspacePaths({
      mode: "shared",
      username: "alice@bvbrc",
      path: "bob@bvbrc/shared",
      myWorkspaceRoot: "alice@bvbrc",
    });
    expect(paths.currentDirectoryPath).toBe("/bob@bvbrc/shared");
  });

  it("falls back to username when myWorkspaceRoot is empty", () => {
    const paths = computeWorkspacePaths({
      mode: "home",
      username: "alice",
      path: "",
      myWorkspaceRoot: "",
    });
    expect(paths.currentUserWorkspaceRoot).toBe("/alice");
    expect(paths.currentDirectoryPath).toBe("/alice/home");
  });
});

describe("buildHomePath", () => {
  it("normalizes usernames and trims relative paths", () => {
    expect(buildHomePath("alice", "/folder/item/")).toBe(
      "/alice@bvbrc/home/folder/item",
    );
    expect(buildHomePath("alice@bvbrc", "")).toBe("/alice@bvbrc/home");
  });
});

describe("canWriteToCurrentDir", () => {
  const base = {
    fullPath: "/bob@bvbrc/project",
    currentUser: "alice",
    fullWorkspaceUsername: "alice@bvbrc",
    myWorkspaceRoot: "alice@bvbrc",
  };

  it("returns false for public mode", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "public",
        currentDirPermissions: undefined,
      }),
    ).toBe(false);
  });

  it("returns true when the path is inside the user's workspace", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        fullPath: "/alice@bvbrc/project",
        currentDirPermissions: undefined,
      }),
    ).toBe(true);
  });

  it("returns true when permissions grant write to the current user", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        currentDirPermissions: {
          "/bob@bvbrc/project": [
            ["alice", "w"],
            ["carol", "r"],
          ],
        },
      }),
    ).toBe(true);
  });

  it("grants write through the full user@realm row list_permissions returns", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        currentDirPermissions: {
          "/bob@bvbrc/project": [
            ["carol@bvbrc", "r"],
            ["alice@bvbrc", "w"],
          ],
        },
      }),
    ).toBe(true);
  });

  it("does not grant write to another user's row or to a read-only row of the current user", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        currentDirPermissions: {
          "/bob@bvbrc/project": [
            ["carol@bvbrc", "w"],
            ["alice@bvbrc", "r"],
          ],
        },
      }),
    ).toBe(false);
  });

  it("reads the permission row of a legacy @patricbrc.org user by its full workspace name", () => {
    const legacy = {
      ...base,
      currentUser: "legacy",
      fullWorkspaceUsername: "legacy@patricbrc.org",
      myWorkspaceRoot: "legacy@patricbrc.org",
      mode: "shared" as const,
    };
    expect(
      canWriteToCurrentDir({
        ...legacy,
        currentDirPermissions: {
          "/bob@bvbrc/project": [["legacy@patricbrc.org", "a"]],
        },
      }),
    ).toBe(true);
    expect(
      canWriteToCurrentDir({
        ...legacy,
        fullWorkspaceUsername: "legacy@bvbrc",
        currentDirPermissions: {
          "/bob@bvbrc/project": [["legacy@patricbrc.org", "a"]],
        },
      }),
    ).toBe(false);
    expect(
      canWriteToCurrentDir({
        ...legacy,
        fullPath: "/legacy@patricbrc.org/project",
        currentDirPermissions: undefined,
      }),
    ).toBe(true);
  });

  it("reads the permission row under the folder's own name, % included", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        fullPath: "/bob@bvbrc/a%20b",
        currentDirPermissions: {
          "/bob@bvbrc/a%20b": [["alice@bvbrc", "w"]],
          "/bob@bvbrc/a b": [["alice@bvbrc", "r"]],
        },
      }),
    ).toBe(true);
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        fullPath: "/bob@bvbrc/50%",
        currentDirPermissions: { "/bob@bvbrc/50%": [["alice@bvbrc", "w"]] },
      }),
    ).toBe(true);
  });

  it("returns false when permissions only grant read", () => {
    expect(
      canWriteToCurrentDir({
        ...base,
        mode: "shared",
        currentDirPermissions: {
          "/bob@bvbrc/project": [["alice", "r"]],
        },
      }),
    ).toBe(false);
  });
});

describe("hasWorkspaceWritePermission", () => {
  it("owns the shared o/a/w predicate", () => {
    expect(hasWorkspaceWritePermission("o", "n")).toBe(true);
    expect(hasWorkspaceWritePermission("r", "a")).toBe(true);
    expect(hasWorkspaceWritePermission("rw", "n")).toBe(true);
    expect(hasWorkspaceWritePermission("r", "n")).toBe(false);
  });
});

describe("sanitizePathSegment", () => {
  it("trims whitespace", () => {
    expect(sanitizePathSegment("  hello  ")).toBe("hello");
  });

  it("removes null bytes", () => {
    expect(sanitizePathSegment("foo\0bar")).toBe("foobar");
  });

  it("removes control characters", () => {
    expect(sanitizePathSegment("foo\x01\x1Fbar")).toBe("foobar");
  });

  it("removes DEL character (\\u007F)", () => {
    expect(sanitizePathSegment("foo\x7Fbar")).toBe("foobar");
  });

  it("returns empty string for non-string input", () => {
    expect(sanitizePathSegment(123 as unknown as string)).toBe("");
    expect(sanitizePathSegment(null as unknown as string)).toBe("");
  });

  it("passes through normal strings unchanged", () => {
    expect(sanitizePathSegment("my-file.txt")).toBe("my-file.txt");
  });
});

describe("encodeWorkspaceSegment", () => {
  it("encodes special characters", () => {
    expect(encodeWorkspaceSegment("hello world")).toBe("hello%20world");
  });

  it("sanitizes input before encoding", () => {
    expect(encodeWorkspaceSegment("  foo\0bar  ")).toBe("foobar");
  });

  it("keeps RFC 3986 sub-delimiters readable in workspace segments", () => {
    expect(encodeWorkspaceSegment("Run 1, 2 & 3 (final)")).toBe(
      "Run%201,%202%20&%203%20(final)",
    );
    expect(encodeWorkspaceSegment("user@bvbrc")).toBe("user@bvbrc");
    expect(encodeWorkspaceSegment("a/b")).toBe("a%2Fb");
  });
});

describe("parsePathSegments", () => {
  it("splits a path into segments", () => {
    expect(parsePathSegments("/user@bvbrc/home/folder")).toEqual([
      "user@bvbrc",
      "home",
      "folder",
    ]);
  });

  it("filters out empty segments from double slashes", () => {
    expect(parsePathSegments("/a//b")).toEqual(["a", "b"]);
  });

  it("sanitizes each segment", () => {
    expect(parsePathSegments("/ok/ba\0d")).toEqual(["ok", "bad"]);
  });

  it("handles path without leading slash", () => {
    expect(parsePathSegments("a/b/c")).toEqual(["a", "b", "c"]);
  });
});

describe("buildEncodedSegmentPath", () => {
  it("encodes and joins segments", () => {
    expect(buildEncodedSegmentPath(["user@bvbrc", "home", "my folder"])).toBe(
      "user@bvbrc/home/my%20folder",
    );
  });
});

describe("workspace table destinations", () => {
  it("builds folder destinations for each view mode", () => {
    const item = {
      name: "my folder",
      path: "/bob@bvbrc/shared/my folder",
    };

    expect(
      workspaceItemDestination(
        { mode: "home", path: "parent", username: "alice@bvbrc" },
        item,
      ),
    ).toBe("/workspace/alice@bvbrc/home/parent/my%20folder");
    expect(
      workspaceItemDestination(
        { mode: "shared", path: "", username: "alice@bvbrc" },
        item,
      ),
    ).toBe("/workspace/bob@bvbrc/shared/my%20folder");
    expect(
      workspaceItemDestination(
        { mode: "public", path: "", username: "" },
        item,
      ),
    ).toBe("/workspace/public/bob@bvbrc/shared/my%20folder");
  });

  it("prefers basePath over path for home destinations", () => {
    const item = { name: "child", path: "/alice@bvbrc/home/ignored/child" };

    expect(
      workspaceItemDestination(
        {
          mode: "home",
          path: "results/myjob",
          username: "alice@bvbrc",
          basePath: "results/.myjob",
        },
        item,
      ),
    ).toBe("/workspace/alice@bvbrc/home/results/.myjob/child");
  });

  it("ignores basePath outside home mode", () => {
    const item = { name: "child", path: "/bob@bvbrc/shared/child" };

    expect(
      workspaceItemDestination(
        {
          mode: "shared",
          path: "bob@bvbrc/shared",
          username: "alice@bvbrc",
          basePath: "bob@bvbrc/.shared",
        },
        item,
      ),
    ).toBe("/workspace/bob@bvbrc/shared/child");
    expect(
      workspaceItemDestination(
        {
          mode: "public",
          path: "bob@bvbrc/shared",
          username: "",
          basePath: "bob@bvbrc/.shared",
        },
        item,
      ),
    ).toBe("/workspace/public/bob@bvbrc/shared/child");
  });

  it("omits the username segment from home destinations when username is empty", () => {
    expect(
      workspaceItemDestination(
        { mode: "home", path: "parent", username: "" },
        { name: "child", path: "/parent/child" },
      ),
    ).toBe("/workspace/home/parent/child");
  });

  it("builds parent destinations at mode boundaries", () => {
    expect(
      workspaceParentDestination({
        mode: "home",
        path: "parent/child",
        username: "alice@bvbrc",
      }),
    ).toBe("/workspace/alice@bvbrc/home/parent");
    expect(
      workspaceParentDestination({
        mode: "shared",
        path: "bob@bvbrc",
        username: "bob@bvbrc",
        sharedRootUsername: "alice@bvbrc",
      }),
    ).toBe("/workspace/alice@bvbrc");
    expect(
      workspaceParentDestination({
        mode: "public",
        path: "bob@bvbrc",
        username: "bob@bvbrc",
      }),
    ).toBe("/workspace/public");
  });

  it("builds the leading-row workspace destination", () => {
    expect(workspaceRootDestination("alice@bvbrc")).toBe(
      "/workspace/alice@bvbrc",
    );
    expect(workspaceRootDestination("")).toBe("/workspace/shared");
  });
});

describe("buildWorkspaceBreadcrumbs", () => {
  it("describes home breadcrumbs and shortens the current username", () => {
    expect(
      buildWorkspaceBreadcrumbs({
        mode: "home",
        path: "my folder/child",
        username: "alice@bvbrc",
        currentUsername: "alice",
      }),
    ).toEqual([
      {
        label: "alice",
        href: "/workspace/alice@bvbrc",
        icon: "home",
        muted: true,
      },
      {
        label: "home",
        href: "/workspace/alice@bvbrc/home",
        muted: true,
      },
      {
        label: "my folder",
        href: "/workspace/alice@bvbrc/home/my%20folder",
        muted: true,
      },
      { label: "child", href: undefined, muted: false },
    ]);
  });

  it("keeps a home folder named like the user's account in full", () => {
    const steps = buildWorkspaceBreadcrumbs({
      mode: "home",
      path: "alice@bvbrc",
      username: "alice@bvbrc",
      currentUsername: "alice",
    });
    expect(steps.at(-1)?.label).toBe("alice@bvbrc");
  });

  it("labels a folder whose name holds % by its own name", () => {
    const steps = buildWorkspaceBreadcrumbs({
      mode: "home",
      path: "a%20b/50%",
      username: "alice@bvbrc",
      currentUsername: "alice",
    });
    expect(steps.slice(-2)).toEqual([
      {
        label: "a%20b",
        href: "/workspace/alice@bvbrc/home/a%2520b",
        muted: true,
      },
      { label: "50%", href: undefined, muted: false },
    ]);
  });

  it("describes public and shared roots with their navigation policy", () => {
    expect(
      buildWorkspaceBreadcrumbs({
        mode: "public",
        path: "",
        username: "",
      }),
    ).toEqual([
      {
        label: "Public Workspaces",
        href: undefined,
        icon: "public",
        muted: false,
      },
    ]);
    expect(
      buildWorkspaceBreadcrumbs({
        mode: "shared",
        path: "bob@bvbrc/folder",
        username: "bob@bvbrc",
        currentUsername: "alice",
        workspaceRootUsername: "alice@bvbrc",
      }),
    ).toEqual([
      {
        label: "bob@bvbrc",
        href: "/workspace/alice@bvbrc",
        muted: true,
      },
      { label: "folder", href: undefined, muted: false },
    ]);
  });
});

describe("buildWorkspaceBreadcrumbs public and root modes", () => {
  it("links each public ancestor under /workspace/public and leaves the last unlinked", () => {
    expect(
      buildWorkspaceBreadcrumbs({
        mode: "public",
        path: "bob@bvbrc/data/reads",
        username: "bob@bvbrc",
      }),
    ).toEqual([
      {
        label: "Public Workspaces",
        href: "/workspace/public",
        icon: "public",
        muted: true,
      },
      {
        label: "bob@bvbrc",
        href: "/workspace/public/bob@bvbrc",
        muted: true,
      },
      {
        label: "data",
        href: "/workspace/public/bob@bvbrc/data",
        muted: true,
      },
      { label: "reads", href: undefined, muted: false },
    ]);
  });

  it("gives root mode one crumb that links to the username's workspace", () => {
    expect(
      buildWorkspaceBreadcrumbs({
        mode: "root",
        path: "",
        username: "alice@bvbrc",
        currentUsername: "alice",
      }),
    ).toEqual([{ label: "alice", href: "/workspace/alice@bvbrc" }]);
  });
});

describe("workspaceUsername", () => {
  it("returns empty string for null user", () => {
    expect(workspaceUsername(null)).toBe("");
  });

  it("returns empty string when username is missing", () => {
    expect(workspaceUsername({ username: undefined })).toBe("");
  });

  it("returns username when no realm", () => {
    expect(workspaceUsername({ username: "testuser" })).toBe("testuser");
  });

  it("keeps a legacy PATRIC realm instead of assuming bvbrc", () => {
    expect(
      workspaceUsername({ username: "clark.cucinell", realm: "patricbrc.org" }),
    ).toBe("clark.cucinell@patricbrc.org");
  });

  it("uses the canonical id, not the login name, when both are present", () => {
    expect(
      workspaceUsername({
        id: "Clark.Cucinell",
        username: "clark.cucinell",
        realm: "patricbrc.org",
      }),
    ).toBe("Clark.Cucinell@patricbrc.org");
  });

  it("does not append the realm twice to an already qualified id", () => {
    expect(
      workspaceUsername({
        username: "testuser@patricbrc.org",
        realm: "patricbrc.org",
      }),
    ).toBe("testuser@patricbrc.org");
  });
});

describe("withWorkspaceRealm", () => {
  it("gives a bare name the default realm", () => {
    expect(withWorkspaceRealm("alice")).toBe(`alice@${defaultRealm}`);
  });

  it("leaves a name that already names a realm alone", () => {
    expect(withWorkspaceRealm("alice@bvbrc")).toBe("alice@bvbrc");
    expect(withWorkspaceRealm("clark.cucinell@patricbrc.org")).toBe(
      "clark.cucinell@patricbrc.org",
    );
  });
});

describe("pathSegments", () => {
  it("ignores leading, trailing and repeated slashes", () => {
    expect(pathSegments("//alice@bvbrc//home/a/")).toEqual([
      "alice@bvbrc",
      "home",
      "a",
    ]);
    expect(pathSegments("")).toEqual([]);
    expect(pathSegments("/")).toEqual([]);
  });
});

// The one answer for "the file name of a workspace path": every site that names a file by its
// path calls `lastSegment`, and a site that shows the raw path for a path with no segments
// writes `lastSegment(path) || path`.
describe("lastSegment", () => {
  it("names a path by its last segment", () => {
    expect(lastSegment("/alice@bvbrc/home/reads_1.fq")).toBe("reads_1.fq");
    expect(lastSegment("reads_1.fq")).toBe("reads_1.fq");
  });

  it("ignores trailing and repeated slashes, so a folder path names the folder", () => {
    expect(lastSegment("/alice@bvbrc/home/Experiments/")).toBe("Experiments");
    expect(lastSegment("/alice@bvbrc//home///Experiments//")).toBe("Experiments");
  });

  it("is empty for a path with no segments, never the path itself", () => {
    expect(lastSegment("")).toBe("");
    expect(lastSegment("/")).toBe("");
    expect(lastSegment("//")).toBe("");
  });

  it("does not decode a name", () => {
    expect(lastSegment("/alice@bvbrc/home/my%20reads.fq")).toBe("my%20reads.fq");
  });

  it("keeps a dot name and a space as they are", () => {
    expect(lastSegment("/alice@bvbrc/home/.job_results")).toBe(".job_results");
    expect(lastSegment("/alice@bvbrc/home/my reads.fq")).toBe("my reads.fq");
  });
});

describe("publicWorkspacesLabel", () => {
  // The only spelling of the name in the app's source: src/__tests__/public-workspaces-label.test.ts.
  it("is the place's name, title case", () => {
    expect(publicWorkspacesLabel).toBe("Public Workspaces");
  });
});
