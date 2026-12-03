import { deliveryWindowMs } from "@/lib/vaxpipe/results-stage";

import { deliveryDeadlineMs } from "../run-page-utils";
import { runSummary } from "./run-test-data";

describe("deliveryDeadlineMs", () => {
  it("is the end of the delivery window after completion", () => {
    const completedAt = "2026-12-02T10:07:00Z";

    expect(deliveryDeadlineMs(runSummary({ completedAt }))).toBe(
      Date.parse(completedAt) + deliveryWindowMs,
    );
  });

  it("is undefined without a usable completion time, and without a run", () => {
    expect(deliveryDeadlineMs(runSummary({ completedAt: null }))).toBeUndefined();
    expect(
      deliveryDeadlineMs(runSummary({ completedAt: "not a date" })),
    ).toBeUndefined();
    expect(deliveryDeadlineMs(undefined)).toBeUndefined();
  });
});
