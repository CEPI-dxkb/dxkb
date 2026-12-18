import { clearAccountCaches } from "@/lib/account-caches";

import {
  captureRunsListGeneration,
  getCachedRunsList,
  invalidateRunsListCache,
  setCachedRunsList,
} from "../runs-list-cache";
import type { VaxpipeRunsList } from "../gowe-types";

const samplePayload = (id: string): VaxpipeRunsList => ({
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

  describe("size caps", () => {
    const user = (index: number) => `u${String(index)}@bvbrc`;
    function put(index: number, now: number): void {
      setCachedRunsList(
        user(index),
        "tok",
        samplePayload(`run${String(index)}`),
        captureRunsListGeneration(user(index), "tok"),
        now,
      );
    }

    it("evicts the oldest entry once 200 live entries are cached", () => {
      for (let index = 0; index < 200; index += 1) put(index, 0);

      put(200, 1_000);

      expect(getCachedRunsList(user(0), "tok", 1_000)).toBeNull();
      expect(getCachedRunsList(user(1), "tok", 1_000)).toEqual(
        samplePayload("run1"),
      );
      expect(getCachedRunsList(user(200), "tok", 1_000)).toEqual(
        samplePayload("run200"),
      );
    });

    it("sweeps expired entries first, so a full cache keeps its live ones", () => {
      for (let index = 0; index < 200; index += 1) {
        put(index, index === 150 ? 5_000 : 0);
      }

      // Entries written at 0 expired at 10_000; the one written at 5_000 did not.
      put(200, 12_000);

      expect(getCachedRunsList(user(1), "tok", 0)).toBeNull();
      expect(getCachedRunsList(user(199), "tok", 0)).toBeNull();
      expect(getCachedRunsList(user(150), "tok", 12_000)).toEqual(
        samplePayload("run150"),
      );
      expect(getCachedRunsList(user(200), "tok", 12_000)).toEqual(
        samplePayload("run200"),
      );
    });

    it("keeps at most 500 invalidation generations, dropping the oldest key", () => {
      const baseline = captureRunsListGeneration("never@bvbrc", "tok");
      for (let index = 0; index < 501; index += 1) {
        invalidateRunsListCache(user(index), "tok");
      }

      // The oldest key fell back to the clear baseline; the others kept theirs.
      expect(captureRunsListGeneration(user(0), "tok")).toBe(baseline);
      expect(captureRunsListGeneration(user(1), "tok")).toBeGreaterThan(
        baseline,
      );
      expect(captureRunsListGeneration(user(500), "tok")).toBeGreaterThan(
        baseline,
      );
    });
  });
});
