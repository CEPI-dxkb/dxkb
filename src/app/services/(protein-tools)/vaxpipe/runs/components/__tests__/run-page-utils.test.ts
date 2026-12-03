import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import { deliveryWindowMs } from "@/lib/vaxpipe/results-stage";

import { deliveryDeadlineMs, outputFolderHref } from "../run-page-utils";
import { deliveredSnapshot, runSummary } from "./run-test-data";

describe("outputFolderHref", () => {
  const folderHref = buildFolderHref("/e2e@bvbrc/home/Vaxpipe/sample-a");

  it("links the folder of a ws:// destination, with three slashes or two", () => {
    expect(outputFolderHref("ws:///e2e@bvbrc/home/Vaxpipe/sample-a")).toBe(
      folderHref,
    );
    expect(outputFolderHref("ws://e2e@bvbrc/home/Vaxpipe/sample-a")).toBe(
      folderHref,
    );
  });

  it("has no link for a location that is not a workspace path", () => {
    expect(outputFolderHref("file:///e2e@bvbrc/home/Vaxpipe")).toBeNull();
    expect(outputFolderHref("https://example.org/home")).toBeNull();
    expect(outputFolderHref("ws:///")).toBeNull();
    expect(outputFolderHref(null)).toBeNull();
    expect(outputFolderHref("")).toBeNull();
  });

  it("has no link for a location with a . or .. segment, which would resolve out of its folder", () => {
    expect(
      outputFolderHref("ws:///e2e@bvbrc/home/../../other@bvbrc/home"),
    ).toBeNull();
    expect(outputFolderHref("ws:///e2e@bvbrc/home/./Vaxpipe")).toBeNull();
  });
});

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
