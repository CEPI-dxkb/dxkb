import { reportAppIds } from "../workspace-job-action-bar";

describe("report action for a Protein Structure Prediction job", () => {
  it("is a report app", () => {
    expect(reportAppIds.has("PredictStructure")).toBe(true);
  });
});
