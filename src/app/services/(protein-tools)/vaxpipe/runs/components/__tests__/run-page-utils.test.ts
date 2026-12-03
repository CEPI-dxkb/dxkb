import { deliveryWindowMs } from "@/lib/vaxpipe/results-stage";

import { deliveryDeadlineMs } from "../run-page-utils";
import { deliveredSnapshot, runSummary } from "./run-test-data";

const uploading = (overrides: Parameters<typeof deliveredSnapshot>[0] = {}) =>
  deliveredSnapshot({ outputState: "uploading", ...overrides }).run;

describe("deliveryDeadlineMs", () => {
  it("is the end of the delivery window after completion", () => {
    const completedAt = "2026-12-02T10:07:00Z";

    expect(deliveryDeadlineMs(uploading({ completedAt }))).toBe(
      Date.parse(completedAt) + deliveryWindowMs,
    );
  });

  it("runs from the creation time plus the wall time when the completion time is missing", () => {
    expect(
      deliveryDeadlineMs(
        uploading({
          completedAt: null,
          createdAt: "2026-12-02T10:00:00Z",
          wallSeconds: 420,
        }),
      ),
    ).toBe(Date.parse("2026-12-02T10:07:00Z") + deliveryWindowMs);
  });

  it("is already over for a run with no usable time at all", () => {
    expect(
      deliveryDeadlineMs(uploading({ completedAt: null, createdAt: null })),
    ).toBe(Number.NEGATIVE_INFINITY);
  });

  it("is undefined for a run that is not waiting for delivery, and without a run", () => {
    expect(deliveryDeadlineMs(runSummary())).toBeUndefined();
    expect(deliveryDeadlineMs(deliveredSnapshot().run)).toBeUndefined();
    expect(
      deliveryDeadlineMs(uploading({ outputState: "upload_failed" })),
    ).toBeUndefined();
    expect(deliveryDeadlineMs(undefined)).toBeUndefined();
  });
});
