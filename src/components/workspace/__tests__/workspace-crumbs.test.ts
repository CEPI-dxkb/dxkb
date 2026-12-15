import {
  workspaceCrumbs,
  workspaceTitle,
} from "../workspace-breadcrumbs";

describe("workspaceCrumbs", () => {
  it("builds the ancestor trail", () => {
    // The browser's path is relative to the mode's root (here the home folder), so the
    // trail runs user, home, then each ancestor folder; the current folder is the title.
    expect(
      workspaceCrumbs({
        mode: "home",
        path: "Experiments/Run 1",
        username: "demo@bvbrc",
        currentUsername: "demo",
      }),
    ).toEqual([
      { label: "demo", href: "/workspace/demo@bvbrc" },
      { label: "home", href: "/workspace/demo@bvbrc/home" },
      { label: "Experiments", href: "/workspace/demo@bvbrc/home/Experiments" },
    ]);
  });

  it("has no trail at a home root, where the user name is the title", () => {
    expect(
      workspaceCrumbs({
        mode: "home",
        path: "",
        username: "demo@bvbrc",
        currentUsername: "demo",
      }),
    ).toEqual([]);
    expect(
      workspaceTitle({
        mode: "home",
        path: "",
        username: "demo@bvbrc",
        currentUsername: "demo",
      }),
    ).toBe("demo");
  });

  it("titles a folder by its own name", () => {
    expect(
      workspaceTitle({
        mode: "home",
        path: "Experiments/Run 1",
        username: "demo@bvbrc",
        currentUsername: "demo",
      }),
    ).toBe("Run 1");
  });

  it("titles the workspace list and the public root by their names, with no trail", () => {
    const shared = {
      mode: "root" as const,
      path: "",
      username: "demo@bvbrc",
      currentUsername: "demo",
    };
    expect(workspaceTitle(shared)).toBe("Shared with me");
    expect(workspaceCrumbs(shared)).toEqual([]);

    const publicRoot = {
      mode: "public" as const,
      path: "",
      username: "",
      currentUsername: "demo",
    };
    expect(workspaceTitle(publicRoot)).toBe("Public workspaces");
    expect(workspaceCrumbs(publicRoot)).toEqual([]);
  });

  it("starts a public trail at Public workspaces", () => {
    expect(
      workspaceCrumbs({
        mode: "public",
        path: "other@bvbrc/data/reads",
        username: "other@bvbrc",
        currentUsername: "demo",
      }).map((crumb) => crumb.label),
    ).toEqual(["Public workspaces", "other@bvbrc", "data"]);
  });

  it("walks a shared folder back through the current user's own root", () => {
    expect(
      workspaceCrumbs({
        mode: "shared",
        path: "other@bvbrc/shared-folder/sub",
        username: "other@bvbrc",
        currentUsername: "demo",
        workspaceRootUsername: "demo@bvbrc",
      }),
    ).toEqual([
      { label: "other@bvbrc", href: "/workspace/demo@bvbrc" },
      {
        label: "shared-folder",
        href: "/workspace/other@bvbrc/shared-folder",
      },
    ]);
  });
});
