import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { neverRespond } from "@/test-helpers/upstream-failures";

import { goweCall } from "../gowe-http";

const goweUrl = "https://gowe.test/api/v1";

const ok = (data: unknown) =>
  HttpResponse.json({ status: "ok", request_id: "r1", data });

describe("goweCall", () => {
  beforeEach(() => {
    vi.stubEnv("GOWE_API_URL", `${goweUrl}/`);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends a PUT with no body without a Content-Type", async () => {
    let seen: { method: string; contentType: string | null; body: string } | null =
      null;
    server.use(
      http.put(`${goweUrl}/submissions/sub_x/cancel`, async ({ request }) => {
        seen = {
          method: request.method,
          contentType: request.headers.get("content-type"),
          body: await request.text(),
        };
        return ok({ cancelled: true });
      }),
    );

    const result = await goweCall("tok", "/submissions/sub_x/cancel", {
      method: "PUT",
    });

    expect(result.data).toEqual({ cancelled: true });
    expect(seen).toEqual({ method: "PUT", contentType: null, body: "" });
  });

  it("sends a JSON body with a Content-Type and the raw token", async () => {
    let seen: {
      authorization: string | null;
      contentType: string | null;
      body: unknown;
    } | null = null;
    server.use(
      http.post(`${goweUrl}/submissions`, async ({ request }) => {
        seen = {
          authorization: request.headers.get("authorization"),
          contentType: request.headers.get("content-type"),
          body: await request.json(),
        };
        return ok({ id: "sub_1" });
      }),
    );

    await goweCall("tok", "/submissions", { method: "POST", body: { a: 1 } });

    expect(seen).toEqual({
      authorization: "tok",
      contentType: "application/json",
      body: { a: 1 },
    });
  });

  it("aborts when the caller's signal does", async () => {
    server.use(http.get(`${goweUrl}/submissions/sub_x`, neverRespond));
    const controller = new AbortController();

    const call = goweCall("tok", "/submissions/sub_x", {
      signal: controller.signal,
    });
    controller.abort();

    await expect(call).rejects.toMatchObject({ name: "AbortError" });
  });

  it("keeps the query string of the path verbatim", async () => {
    let seenUrl = "";
    server.use(
      http.get(`${goweUrl}/submissions/sub_x/timing`, ({ request }) => {
        seenUrl = request.url;
        return ok({ tasks: [] });
      }),
    );

    await goweCall("tok", "/submissions/sub_x/timing?include_children=true");

    expect(seenUrl).toBe(
      `${goweUrl}/submissions/sub_x/timing?include_children=true`,
    );
  });

  it("keeps the status and message of a 403 answer", async () => {
    server.use(
      http.get(`${goweUrl}/submissions/sub_x`, () =>
        HttpResponse.json(
          { error: { code: "forbidden", message: "not your run" } },
          { status: 403 },
        ),
      ),
    );

    const failure = await goweCall("tok", "/submissions/sub_x").then(
      () => null,
      (error: unknown) => error as { status?: number; message: string },
    );

    expect(failure?.status).toBe(403);
    expect(failure?.message).toContain("not your run");
  });

  it("says GOWE_API_URL is missing, as a 503 the route can show", async () => {
    vi.stubEnv("GOWE_API_URL", "");

    const failure = await goweCall("tok", "/workflows").then(
      () => null,
      (error: unknown) => error as { status?: number; message: string },
    );

    expect(failure?.status).toBe(503);
    expect(failure?.message).toContain("GOWE_API_URL");
  });

  it.each(["gowe:8080/api/v1", "ftp://gowe.test/api/v1"])(
    "says GOWE_API_URL is misconfigured, without echoing it, when it is %s",
    async (value) => {
      vi.stubEnv("GOWE_API_URL", value);

      const failure = await goweCall("tok", "/workflows").then(
        () => null,
        (error: unknown) => error as { status?: number; message: string },
      );

      expect(failure?.status).toBe(503);
      expect(failure?.message).toContain("GOWE_API_URL");
      expect(failure?.message).toContain("misconfigured");
      expect(failure?.message).not.toContain(value);
    },
  );
});
