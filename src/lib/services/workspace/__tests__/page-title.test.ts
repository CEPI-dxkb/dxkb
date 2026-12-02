import { workspaceFolderTitle } from "../page-title";

describe("workspaceFolderTitle", () => {
  it("names the folder being browsed", () => {
    expect(workspaceFolderTitle(["Assemblies", "run 1"], "Home")).toBe(
      "run 1 | Workspace",
    );
  });

  it("uses the fallback with no folder segment", () => {
    expect(workspaceFolderTitle([], "Home")).toBe("Home | Workspace");
    expect(workspaceFolderTitle([undefined, ""], "Home")).toBe("Home | Workspace");
  });

  it("takes segments as generateMetadata gives them, already decoded", () => {
    // A folder literally named "a%20b" keeps its name.
    expect(workspaceFolderTitle(["a%20b"], "Home")).toBe("a%20b | Workspace");
  });

  it("names the kind of workspace", () => {
    expect(
      workspaceFolderTitle(["owner@bvbrc"], "Public Workspaces", "Public Workspaces"),
    ).toBe("owner@bvbrc | Public Workspaces");
  });
});
