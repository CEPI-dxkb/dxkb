import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";

import { fetchFeaturesFromGroup } from "../feature";

/**
 * Aborts as a browser page does, with the page's own `DOMException`: under
 * jsdom, Node's fetch would otherwise reject with a `DOMException` from
 * another realm, which no browser produces.
 */
function abortFromPage(controller: AbortController): void {
  controller.abort(new DOMException("The operation was aborted.", "AbortError"));
}

/** Holds the response until the request is aborted, so a dropped `signal` leaves the call hanging. */
function answerOnlyOnAbort(request: Request): Promise<Response> {
  return new Promise((resolve) => {
    const answer = () => {
      resolve(HttpResponse.json({ results: [{ feature_id: "fig|1.1.peg.1" }] }));
    };
    if (request.signal.aborted) answer();
    request.signal.addEventListener("abort", answer);
  });
}

describe("fetchFeaturesFromGroup", () => {
  it.each([
    ["an empty path", ""],
    ["a whitespace-only path", "   "],
  ])("returns [] for %s", async (_label, path) => {
    const result = await fetchFeaturesFromGroup(path);
    expect(result).toEqual([]);
  });

  it("fetches features and returns data.results on success", async () => {
    const features = [
      { feature_id: "fig|123.4.peg.1", product: "hypothetical protein" },
      { feature_id: "fig|123.4.peg.2", product: "kinase" },
    ];

    let capturedBody: unknown;

    server.use(
      http.post("/api/services/feature/from-group", async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ results: features });
      }),
    );

    const result = await fetchFeaturesFromGroup("/my/feature/group");

    expect(capturedBody).toEqual({ feature_group_path: "/my/feature/group" });
    expect(result).toEqual(features);
  });

  it("throws on HTTP error", async () => {
    server.use(
      http.post("/api/services/feature/from-group", () => {
        return HttpResponse.json({ error: "group not found" }, { status: 404 });
      }),
    );

    await expect(fetchFeaturesFromGroup("/bad/path")).rejects.toThrow("group not found");
  });

  it("returns [] when the request is aborted", async () => {
    const controller = new AbortController();
    server.use(
      http.post("/api/services/feature/from-group", ({ request }) => {
        abortFromPage(controller);
        return answerOnlyOnAbort(request);
      }),
    );

    const result = await fetchFeaturesFromGroup("/some/path", {
      signal: controller.signal,
    });

    expect(result).toEqual([]);
  });
});
