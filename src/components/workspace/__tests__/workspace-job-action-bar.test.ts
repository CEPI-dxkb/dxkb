import type { ResolvedPathObject } from "@/lib/services/workspace/types";
import { findReportPath, reportAppIds } from "../workspace-job-action-bar";

function jobMeta(
  appId: string,
  outputFiles: [string, string][],
): ResolvedPathObject {
  return {
    name: "TestJob",
    type: "job_result",
    path: "/user/home/TestJob",
    creation_time: "2024-01-01",
    id: "job-123",
    owner_id: "user@bvbrc",
    size: 0,
    userMeta: {},
    sysMeta: {},
    jobSysMeta: {
      id: "meta-id-1",
      app: { id: appId, label: appId },
      output_files: outputFiles,
    },
  };
}

describe("report action for a Protein Structure Prediction job", () => {
  it("is a report app", () => {
    expect(reportAppIds.has("PredictStructure")).toBe(true);
  });

  it("opens report.html even when another HTML file is listed first", () => {
    const meta = jobMeta("PredictStructure", [
      ["/user/home/.TestJob/model_1.pdb", "pdb"],
      ["/user/home/.TestJob/reports/summary.html", "html"],
      ["/user/home/.TestJob/report.html", "html"],
    ]);

    expect(findReportPath(meta)).toBe("/user/home/.TestJob/report.html");
  });

  it("has no report when the job produced no HTML", () => {
    const meta = jobMeta("PredictStructure", [
      ["/user/home/.TestJob/model_1.pdb", "pdb"],
      ["/user/home/.TestJob/results.json", "json"],
    ]);

    expect(findReportPath(meta)).toBeNull();
  });
});
