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

  it("is undefined for a run that is not waiting for delivery, and without a run", () => {
    expect(deliveryDeadlineMs(runSummary())).toBeUndefined();
    expect(deliveryDeadlineMs(deliveredSnapshot().run)).toBeUndefined();
    expect(
      deliveryDeadlineMs(uploading({ outputState: "upload_failed" })),
    ).toBeUndefined();
    expect(deliveryDeadlineMs(undefined)).toBeUndefined();
  });
});
