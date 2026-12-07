import { renderHook } from "@testing-library/react";
import { createQueryClientWrapper } from "@/test-helpers/react";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";

vi.mock("@/lib/services/workspace/helpers", () => ({
  getJobResultDotPath: vi.fn(),
}));

import { useJobResultData } from "../use-job-result-data";
import { getJobResultDotPath } from "@/lib/services/workspace/helpers";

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
  it("computes dotPath from getJobResultDotPath", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const wrapper = createQueryClientWrapper();
    const meta = makeResolvedMeta();
    vi.mocked(getJobResultDotPath).mockReturnValue("/user@bvbrc/home/.myJob");

    const { result } = renderHook(
      () => useJobResultData({ resolvedJobMeta: meta }),
      { wrapper },
    );

    expect(getJobResultDotPath).toHaveBeenCalledWith(meta);
    expect(result.current.dotPath).toBe("/user@bvbrc/home/.myJob");
  });

  it("returns empty dotPath when resolvedJobMeta is null", () => {
    const wrapper = createQueryClientWrapper();

    const { result } = renderHook(
      () => useJobResultData({ resolvedJobMeta: null }),
      { wrapper },
    );

    expect(getJobResultDotPath).not.toHaveBeenCalled();
    expect(result.current.dotPath).toBe("");
  });
});
