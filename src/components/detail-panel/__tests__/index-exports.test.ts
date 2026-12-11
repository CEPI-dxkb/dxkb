import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const detailPanelDir = resolve(__dirname, "..");

describe("the detail-panel barrel", () => {
  // The workspace, BLAST and record panels import the barrel; only the Jobs
  // details panel draws logs, and it imports LogSection from its own file.
  it("does not re-export LogSection, so its consumers' routes do not load it", () => {
    expect(
      valueImportsMatching(
        readFileSync(join(detailPanelDir, "index.ts"), "utf8"),
        detailPanelDir,
        /^@\/components\/detail-panel\/log-section$/,
      ),
    ).toEqual([]);
  });
});
