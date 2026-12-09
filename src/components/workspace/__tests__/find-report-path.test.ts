import { findReportPath } from "../workspace-job-action-bar";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";

function jobMeta(
  appId: string,
  outputFiles: string[],
): ResolvedPathObject {
  return {
    name: "job",
    type: "job_result",
    path: "/user@bvbrc/home/job",
    creation_time: "",
    id: "id",
    owner_id: "user@bvbrc",
    size: 0,
    userMeta: {},
    sysMeta: {},
    jobSysMeta: {
      app: { id: appId },
      output_files: outputFiles.map((path) => [path, "id"]),
    },
  } as unknown as ResolvedPathObject;
}

describe("findReportPath", () => {
  it("opens Analysis_Summary.html for a Mobile Element Detection job even when another .html comes first", () => {
    const meta = jobMeta("MobileElementDetection", [
      "/user@bvbrc/home/job/assembly/other_report.html",
      "/user@bvbrc/home/job/Analysis_Summary.html",
    ]);

    expect(findReportPath(meta)).toBe(
      "/user@bvbrc/home/job/Analysis_Summary.html",
    );
  });

  it("falls back to the first .html when the app's own report is absent", () => {
    const meta = jobMeta("MobileElementDetection", [
      "/user@bvbrc/home/job/some_other.html",
    ]);

    expect(findReportPath(meta)).toBe("/user@bvbrc/home/job/some_other.html");
  });

  it("returns null when a job has no .html output", () => {
    const meta = jobMeta("MobileElementDetection", [
      "/user@bvbrc/home/job/virus_summary.tsv",
    ]);

    expect(findReportPath(meta)).toBeNull();
  });
});
