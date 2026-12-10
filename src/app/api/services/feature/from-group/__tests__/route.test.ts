import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { POST } from "../route";
import {
  clearTestCookies,
  json,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";

describe("POST /api/services/feature/from-group", () => {
  beforeEach(() => {
    process.env.BVBRC_WEBSITE_API_URL = "http://mock-api";
    setTestSession();
  });

  afterEach(() => {
    delete process.env.BVBRC_WEBSITE_API_URL;
  });

  it("returns 401 when no auth token", async () => {
    clearTestCookies();

    const req = mockNextRequest({
      method: "POST",
      body: { feature_group_path: "/path/to/group" },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(401);
    expect(await json(res)).toEqual(
      expect.objectContaining({ error: "Authentication required" }),
    );
  });

  it("returns empty results when feature_group_path is missing", async () => {
    const req = mockNextRequest({ method: "POST", body: {} });
    const res = await POST(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: [] });
  });

  it("returns empty results when feature_group_path is empty string", async () => {
    const req = mockNextRequest({
      method: "POST",
      body: { feature_group_path: "   " },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: [] });
  });

  it("URL encodes the feature group path", async () => {
    let capturedUrl: string | undefined;

    server.use(
      http.get("http://mock-api/genome_feature/", ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json([]);
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { feature_group_path: "/user@bvbrc/home/my group" },
    });
    await POST(req, {});

    expect(capturedUrl).toContain(
      "FeatureGroup(%2Fuser%40bvbrc%2Fhome%2Fmy%20group)",
    );
    expect(capturedUrl).toContain(
      "&select(feature_id,patric_id,product,feature_type,genome_id)&limit(1000,0)",
    );
  });

  it("returns results on success", async () => {
    const features = [
      { feature_id: "f1", patric_id: "p1" },
      { feature_id: "f2", patric_id: "p2" },
    ];

    server.use(
      http.get("http://mock-api/genome_feature/", () => {
        return HttpResponse.json(features);
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { feature_group_path: "/user/home/group" },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ results: features });
  });

  it("answers a 5xx as the data service being unavailable", async () => {
    server.use(
      http.get("http://mock-api/genome_feature/", () => {
        return new HttpResponse("err", { status: 502 });
      }),
    );

    const req = mockNextRequest({
      method: "POST",
      body: { feature_group_path: "/user/home/group" },
    });
    const res = await POST(req, {});

    expect(res.status).toBe(502);
    expect(await json(res)).toEqual({
      error: expect.stringMatching(
        /^The BV-BRC data service is unavailable \(HTTP 502/,
      ) as unknown,
      code: "upstream",
    });
  });
});
