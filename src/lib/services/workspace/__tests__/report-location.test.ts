import { reportBackLink } from "../report-location";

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
