import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { useFeatureGroupOptions } from "../use-feature-group-options";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { server } from "@/test-helpers/msw-server";
import {
  fetchFeaturesFromGroup,
  type FeatureSummary,
} from "@/lib/services/feature";

vi.mock("@/lib/services/feature", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/feature")>();
  return {
    ...actual,
    fetchFeaturesFromGroup: vi.fn(actual.fetchFeaturesFromGroup),
  };
});

const fromGroupUrl = "/api/services/feature/from-group";

const sampleFeatures: FeatureSummary[] = [
  { feature_id: "fg1", patric_id: "pf1", product: "Protein A" },
];

describe("useFeatureGroupOptions", () => {
  /** Registers the route and returns the request bodies it received. */
  function serveFromGroup(
    respond: () => Response = () =>
      HttpResponse.json({ results: sampleFeatures }),
  ) {
    const bodies: unknown[] = [];
    server.use(
      http.post(fromGroupUrl, async ({ request }) => {
        bodies.push(await request.json());
        return respond();
      }),
    );
    return bodies;
  }

  it("fetches features when enabled and path is provided", async () => {
    const bodies = serveFromGroup();

    const { result } = renderHook(
      () => useFeatureGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.features).toEqual(sampleFeatures);
    expect(result.current.error).toBeNull();
    expect(bodies).toEqual([{ feature_group_path: "/user/home/group1" }]);
  });

  it("returns empty array and does not fetch when disabled", async () => {
    const bodies = serveFromGroup();
    const { result } = renderHook(
      () => useFeatureGroupOptions("/user/home/group1", false),
      { wrapper: createQueryClientWrapper() },
    );

    expect(result.current.features).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    await settleBackgroundWork();
    expect(bodies).toEqual([]);
  });

  it("returns empty array and does not fetch when path is whitespace", async () => {
    const bodies = serveFromGroup();
    const { result } = renderHook(
      () => useFeatureGroupOptions("   "),
      { wrapper: createQueryClientWrapper() },
    );

    expect(result.current.features).toEqual([]);
    await settleBackgroundWork();
    expect(bodies).toEqual([]);
  });

  it("returns error string and empty features on fetch failure", async () => {
    serveFromGroup(() =>
      HttpResponse.json(
        { error: "Feature group could not be read" },
        { status: 502 },
      ),
    );

    const { result } = renderHook(
      () => useFeatureGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe("Feature group could not be read");
    expect(result.current.features).toEqual([]);
  });

  it("names a failure that carries no message", async () => {
    vi.mocked(fetchFeaturesFromGroup).mockRejectedValueOnce(new Error(""));

    const { result } = renderHook(
      () => useFeatureGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe("Feature group could not be loaded");
  });

  it("condenses a very long failure message", async () => {
    serveFromGroup(() =>
      HttpResponse.json({ error: "x".repeat(500) }, { status: 502 }),
    );

    const { result } = renderHook(
      () => useFeatureGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe(`${"x".repeat(300)}…`);
  });

  it("returns empty array and does not fetch when path is undefined", async () => {
    const bodies = serveFromGroup();
    const { result } = renderHook(
      () => useFeatureGroupOptions(undefined),
      { wrapper: createQueryClientWrapper() },
    );

    expect(result.current.features).toEqual([]);
    await settleBackgroundWork();
    expect(bodies).toEqual([]);
  });

  it("aborts the request when the hook unmounts", async () => {
    let aborted = false;
    let started!: () => void;
    const requestStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    server.use(
      http.post(fromGroupUrl, async ({ request }) => {
        started();
        await new Promise<void>((resolve) => {
          request.signal.addEventListener("abort", () => {
            aborted = true;
            resolve();
          });
        });
        return HttpResponse.json({ results: sampleFeatures });
      }),
    );

    const { unmount } = renderHook(
      () => useFeatureGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );
    await requestStarted;
    unmount();

    await waitFor(() => { expect(aborted).toBe(true); });
  });
});
