import { isWorkspaceBackHref, reportBackLink } from "../report-location";

describe("reportBackLink", () => {
  it("links a report in a job's output folder back to the job", () => {
    expect(
      reportBackLink(
        "/user@bvbrc/home/Assemblies/.my assembly/my assembly_assembly_report.html",
      ),
    ).toEqual({
      href: "/workspace/user@bvbrc/home/Assemblies/my%20assembly",
      kind: "job",
      name: "my assembly",
    });
  });

  it("uses the job for a report nested deeper in the job's output", () => {
    expect(
      reportBackLink("/user@bvbrc/home/.binning/reports/BinningReport.html"),
    ).toEqual({
      href: "/workspace/user@bvbrc/home/binning",
      kind: "job",
      name: "binning",
    });
  });

  it("uses the nearest dot-folder for a job whose own parent is hidden", () => {
    expect(
      reportBackLink("/user@bvbrc/home/.archive/.myjob/report.html"),
    ).toEqual({
      href: "/workspace/user@bvbrc/home/.archive/myjob",
      kind: "job",
      name: "myjob",
    });
  });

  it("goes back to the page the report was opened from, such as a public workspace", () => {
    expect(
      reportBackLink(
        "/owner@bvbrc/Shared Data/.job/report.html",
        "/workspace/public/owner@bvbrc/Shared%20Data/job",
      ),
    ).toEqual({
      href: "/workspace/public/owner@bvbrc/Shared%20Data/job",
      kind: "job",
      name: "job",
    });
  });

  it("falls back to the derived link when the opener page is not a safe workspace path", () => {
    expect(
      reportBackLink("/user@bvbrc/home/.job/report.html", "https://evil.example/")
        ?.href,
    ).toBe("/workspace/user@bvbrc/home/job");
  });

  it("links any other file back to its folder", () => {
    expect(reportBackLink("/user@bvbrc/home/Docs/notes.html")).toEqual({
      href: "/workspace/user@bvbrc/home/Docs",
      kind: "folder",
      name: "Docs",
    });
  });

  it("ignores a bare dot segment", () => {
    expect(reportBackLink("/user@bvbrc/home/./notes.html")).toEqual(
      expect.objectContaining({ kind: "folder" }),
    );
  });

  it("returns null when the file has no parent folder", () => {
    expect(reportBackLink("/report.html")).toBeNull();
    expect(reportBackLink("")).toBeNull();
  });
});

describe("isWorkspaceBackHref", () => {
  it.each([
    "/workspace/user@bvbrc/home/job",
    "/workspace/public/owner@bvbrc/Data",
  ])("accepts the in-app workspace path %s", (value) => {
    expect(isWorkspaceBackHref(value)).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    "/workspace",
    "/viewer/report/x",
    "https://evil.example/workspace/",
    "//evil.example/workspace/",
    "/workspace//evil.example",
    "/workspace/\\evil",
    "/workspace/a\nb",
    "javascript:alert(1)",
  ])("rejects %j", (value) => {
    expect(isWorkspaceBackHref(value)).toBe(false);
  });
});
