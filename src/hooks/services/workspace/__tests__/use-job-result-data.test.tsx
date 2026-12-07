import { renderHook } from "@testing-library/react";
import { createQueryClientWrapper } from "@/test-helpers/react";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";

import { useJobResultData } from "../use-job-result-data";

const makeResolvedMeta = (
  overrides: Partial<ResolvedPathObject> = {},
): ResolvedPathObject => ({
  name: "myJob",
  type: "job_result",
  path: "/user@bvbrc/home/myJob",
  creation_time: "2024-01-01",
  id: "abc123",
  owner_id: "user",
  size: 0,
  userMeta: {},
  sysMeta: {},
  ...overrides,
});

describe("useJobResultData", () => {
  it("puts the dot folder beside the job result under its parent", () => {
    const wrapper = createQueryClientWrapper();
    const meta = makeResolvedMeta();

    const { result } = renderHook(
      () => useJobResultData({ resolvedJobMeta: meta }),
      { wrapper },
    );

    expect(result.current.dotPath).toBe("/user@bvbrc/home/.myJob");
  });

  it("returns empty dotPath when resolvedJobMeta is null", () => {
    const wrapper = createQueryClientWrapper();

    const { result } = renderHook(
      () => useJobResultData({ resolvedJobMeta: null }),
      { wrapper },
    );

    expect(result.current.dotPath).toBe("");
  });
});
