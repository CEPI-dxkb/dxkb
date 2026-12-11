import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";

vi.mock("@/lib/app-service", () => ({
  createAppService: vi.fn(),
}));

import { GET } from "../route";
import { createAppService } from "@/lib/app-service";

const mockCreateAppService = vi.mocked(createAppService);

const mockAppService = {
  fetchJobOutput: vi.fn(),
};

describe("GET /api/services/app-service/jobs/[id]/stdout", () => {
  beforeEach(() => {
    setTestSession();
    mockCreateAppService.mockReturnValue(mockAppService as never);
  });

  it("returns 401 when no auth token is available", async () => {
    clearTestCookies();

    const request = mockNextRequest();

    const response = await GET(request, makeRouteContext({ id: "job-1" }));
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(401);
    expect(data).toEqual(
      expect.objectContaining({ error: "Authentication required" }),
    );
  });

  it("returns plain text stdout output with ETag and Cache-Control on success", async () => {
    const stdoutText = "Build started...\nAssembly complete.";
    mockAppService.fetchJobOutput.mockResolvedValue(stdoutText);

    const request = mockNextRequest();

    const response = await GET(request, makeRouteContext({ id: "job-out" }));
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/plain");
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(response.headers.get("ETag")).toMatch(/^W\/"[A-Za-z0-9_-]{22}"$/);
    expect(text).toBe(stdoutText);
    expect(mockAppService.fetchJobOutput).toHaveBeenCalledWith({
      job_id: "job-out",
      output_type: "stdout",
    });
  });

  it("returns 304 Not Modified when If-None-Match matches weak, strong, list, or wildcard", async () => {
    const stdoutText = "Running step 1...\nRunning step 2...";
    mockAppService.fetchJobOutput.mockResolvedValue(stdoutText);

    const first = await GET(
      mockNextRequest(),
      makeRouteContext({ id: "job-out" }),
    );
    const etag = first.headers.get("ETag") ?? "";
    const strongTag = etag.replace(/^W\//, "");

    for (const ifNoneMatch of [
      etag,
      strongTag,
      `W/"stale-tag", ${etag}`,
      "*",
    ]) {
      const response = await GET(
        mockNextRequest({ headers: { "if-none-match": ifNoneMatch } }),
        makeRouteContext({ id: "job-out" }),
      );
      expect(response.status, ifNoneMatch).toBe(304);
      expect(response.headers.get("ETag")).toBe(etag);
      expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
      expect(await response.text()).toBe("");
    }
  });

  it("returns 200 with updated ETag when stdout changes", async () => {
    mockAppService.fetchJobOutput.mockResolvedValueOnce("line 1\n");
    const first = await GET(
      mockNextRequest(),
      makeRouteContext({ id: "job-out" }),
    );
    const firstEtag = first.headers.get("ETag") ?? "";

    mockAppService.fetchJobOutput.mockResolvedValueOnce("line 1\nline 2\n");
    const second = await GET(
      mockNextRequest({ headers: { "if-none-match": firstEtag } }),
      makeRouteContext({ id: "job-out" }),
    );

    expect(second.status).toBe(200);
    expect(second.headers.get("ETag")).not.toBe(firstEtag);
    expect(await second.text()).toBe("line 1\nline 2\n");
  });
});
