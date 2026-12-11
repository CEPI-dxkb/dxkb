import { clearAccountCaches } from "@/lib/account-caches";

import {
  captureRunsListGeneration,
  getCachedRunsList,
  invalidateRunsListCache,
  setCachedRunsList,
  type RunsListPayload,
} from "../runs-list-cache";

const samplePayload = (id: string): RunsListPayload => ({
  runs: [
    {
      id,
      state: "COMPLETED",
      sample: id,
      outputName: null,
      workflowName: "vaxpipe",
      createdAt: "2026-12-01T00:00:00Z",
      completedAt: null,
    },
  ],
  hasMore: false,
});

describe("runs-list-cache", () => {
  beforeEach(() => {
    clearAccountCaches();
    vi.stubEnv("GOWE_API_URL", "https://gowe.test/api/v1");
  });

  afterEach(() => {
    clearAccountCaches();
    vi.unstubAllEnvs();
  });

  it("ignores writes whose captured generation was invalidated while in flight", () => {
    const generation = captureRunsListGeneration("u@bvbrc", "tok-1");
    invalidateRunsListCache("u@bvbrc", "tok-1");

    setCachedRunsList("u@bvbrc", "tok-1", samplePayload("stale"), generation);

    expect(getCachedRunsList("u@bvbrc", "tok-1")).toBeNull();
  });

  it("does not block another user's in-flight write when one user invalidates", () => {
    const otherGeneration = captureRunsListGeneration("other@bvbrc", "tok-2");
    invalidateRunsListCache("u@bvbrc", "tok-1");

    setCachedRunsList(
      "other@bvbrc",
      "tok-2",
      samplePayload("other_run"),
      otherGeneration,
    );

    expect(getCachedRunsList("other@bvbrc", "tok-2")).toEqual(
      samplePayload("other_run"),
    );
  });

  it("rejects in-flight writes captured before clearAccountCaches", () => {
    const generation = captureRunsListGeneration("u@bvbrc", "tok-1");
    clearAccountCaches();

    setCachedRunsList("u@bvbrc", "tok-1", samplePayload("stale"), generation);

    expect(getCachedRunsList("u@bvbrc", "tok-1")).toBeNull();
  });
});
