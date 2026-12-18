import {
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { anonymousCacheHeaders, dataOperationRoute } from "../route-guards";

afterEach(() => {
  delete process.env.E2E_MOCK_ENABLED;
});

describe("dataOperationRoute", () => {
  it("names an unknown operation with the lower-cased label, privately", async () => {
    const GET = dataOperationRoute({
      label: "Test Viewer",
      scope: "test-viewer",
      operations: ["rows"],
      rateLimits: { rows: 10 },
      read: () => Promise.resolve([]),
    });

    const response = await GET(
      mockNextRequest({ url: "http://localhost:3019/api/test-viewer/columns" }),
      makeRouteContext({ operation: "columns" }),
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Vary")).toBe("Cookie");
    expect(await response.json()).toEqual({
      error: "Unsupported test viewer operation: columns",
      code: "not_found",
    });
  });
});

describe("anonymousCacheHeaders", () => {
  it("is public for an anonymous caller", async () => {
    await expect(anonymousCacheHeaders()).resolves.toEqual({
      "Cache-Control": "public, max-age=300, s-maxage=3600",
      Vary: "Cookie",
    });
    await expect(anonymousCacheHeaders("public, max-age=60")).resolves.toEqual({
      "Cache-Control": "public, max-age=60",
      Vary: "Cookie",
    });
  });

  it.each([
    ["public caching is not allowed", () => undefined, false],
    ["the e2e mocks are on", () => { process.env.E2E_MOCK_ENABLED = "1"; }, true],
    ["the caller is signed in", () => { setTestSession({ token: "bvbrc-token" }); }, true],
  ])("is private when %s", async (_case, arrange, allowPublic) => {
    arrange();
    await expect(anonymousCacheHeaders(undefined, allowPublic)).resolves.toEqual({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    });
  });
});
