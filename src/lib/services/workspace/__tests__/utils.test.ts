import {
  normalizeWorkspaceObjectType,
  isFolderType,
  isFolder,
} from "@/lib/services/workspace/utils";

describe("normalizeWorkspaceObjectType", () => {
  it("lowercases the type string", () => {
    expect(normalizeWorkspaceObjectType("Folder")).toBe("folder");
    expect(normalizeWorkspaceObjectType("JOB_RESULT")).toBe("job_result");
  });

  it("handles null/undefined gracefully", () => {
    expect(normalizeWorkspaceObjectType(null)).toBe("");
    expect(normalizeWorkspaceObjectType(undefined)).toBe("");
  });
});

describe("isFolderType", () => {
  it.each([
    "folder",
    "directory",
    "job_result",
    "modelfolder",
    "genome_group",
    "feature_group",
    "experiment_group",
  ])("returns true for %s", (type) => {
    expect(isFolderType(type)).toBe(true);
  });

  it("returns false for non-folder types", () => {
    expect(isFolderType("contigs")).toBe(false);
    expect(isFolderType("reads")).toBe(false);
    expect(isFolderType("txt")).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(isFolderType("Folder")).toBe(true);
    expect(isFolderType("JOB_RESULT")).toBe(true);
    expect(isFolderType("Genome_Group")).toBe(true);
  });
});

describe("isFolder", () => {
  it.each(["folder", "directory", "modelfolder"])(
    "returns true for %s",
    (type) => {
      expect(isFolder(type)).toBe(true);
    },
  );

  it.each(["job_result", "genome_group", "feature_group", "experiment_group"])(
    "returns false for %s",
    (type) => {
      expect(isFolder(type)).toBe(false);
    },
  );

  it("is case-insensitive", () => {
    expect(isFolder("Folder")).toBe(true);
    expect(isFolder("DIRECTORY")).toBe(true);
  });
});
