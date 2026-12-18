import { http, HttpResponse, type JsonBodyType } from "msw";
import type { MockInstance } from "vitest";

import { server } from "@/test-helpers/msw-server";
import {
  clearTestCookies,
  json,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import {
  connectionRefused,
  connectTimeout,
  maintenancePage,
  maintenanceSummary,
  neverRespond,
  shortenTimeouts,
  stalledBodyUntilAborted,
} from "@/test-helpers/upstream-failures";
import {
  buildUserSearchQuery,
  userSearchMaxLength,
} from "@/lib/users/user-search";
import { GET } from "../route";

const upstreamUrl = "http://mock-user/user/";
const originalUserUrl = process.env.USER_URL;
const sessionToken = "un=chrescobar@bvbrc|signature";

interface UpstreamCall {
  search: string;
  authorization: string | null;
  accept: string | null;
}

function search(q?: string) {
  return GET(
    mockNextRequest({
      url: "http://localhost:3019/api/users/search",
      searchParams: q === undefined ? undefined : { q },
    }),
    {},
  );
}

function upstreamAnswers(resolver: Parameters<typeof http.get>[1]) {
  server.use(http.get(upstreamUrl, resolver));
}

function recordUpstream(rows: JsonBodyType): UpstreamCall[] {
  const calls: UpstreamCall[] = [];
  upstreamAnswers(({ request }) => {
    calls.push({
      search: new URL(request.url).search,
      authorization: request.headers.get("Authorization"),
      accept: request.headers.get("Accept"),
    });
    return HttpResponse.json(rows);
  });
  return calls;
}

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  process.env.USER_URL = "http://mock-user/user";
  setTestSession({ token: sessionToken });
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  if (originalUserUrl === undefined) delete process.env.USER_URL;
  else process.env.USER_URL = originalUserUrl;
  clearTestCookies();
  vi.restoreAllMocks();
});

describe("GET /api/users/search", () => {
  it("maps the service's rows to hits", async () => {
    recordUpstream([
      { id: "dovie", first_name: "Dovie", last_name: "T", realm: "bvbrc" },
      {
        id: "jimdavis",
        first_name: "Jim",
        last_name: "Davis",
        realm: "patricbrc.org",
      },
    ]);

    const res = await search("do");

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      users: [
        { id: "dovie", realm: "bvbrc", firstName: "Dovie", lastName: "T" },
        {
          id: "jimdavis",
          realm: "patricbrc.org",
          firstName: "Jim",
          lastName: "Davis",
        },
      ],
    });
  });

  it("answers an empty list when nobody matches", async () => {
    recordUpstream([]);

    const res = await search("zz");

    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ users: [] });
  });

  it("sends the bare session token, not a Bearer header", async () => {
    const calls = recordUpstream([]);

    await search("do");

    expect(calls).toHaveLength(1);
    expect(calls[0]?.authorization).toBe(sessionToken);
    expect(calls[0]?.accept).toBe("application/json");
  });

  it("sends the trimmed text through the strict query builder", async () => {
    const calls = recordUpstream([]);

    await search("  a(b ");

    expect(calls[0]?.search).toBe(`?${buildUserSearchQuery("a(b") ?? ""}`);
    expect(calls[0]?.search).toContain("re:%5Ea%5C%28b)");
  });

  it("reads the service from USER_URL whether or not it ends in a slash", async () => {
    process.env.USER_URL = "http://mock-user/user/";
    const calls = recordUpstream([]);

    const res = await search("do");

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  describe("when the text is too short", () => {
    it.each([undefined, "", "a", "  ", " a "])(
      "answers 400 for %j without calling the service",
      async (q) => {
        const calls = recordUpstream([]);

        const res = await search(q);

        expect(res.status).toBe(400);
        expect(await json(res)).toEqual({
          error: "Enter at least 2 characters to search for a user.",
          code: "validation",
        });
        expect(calls).toHaveLength(0);
      },
    );
  });

  describe("when the text is too long", () => {
    it("answers 400 for text over the maximum without calling the service", async () => {
      const calls = recordUpstream([]);

      const res = await search("a".repeat(userSearchMaxLength + 1));

      expect(res.status).toBe(400);
      expect(await json(res)).toEqual({
        error: "Enter at most 100 characters to search for a user.",
        code: "validation",
      });
      expect(calls).toHaveLength(0);
    });

    it("counts the trimmed text, so padding does not push it over", async () => {
      const calls = recordUpstream([]);

      const res = await search(` ${"a".repeat(userSearchMaxLength)} `);

      expect(res.status).toBe(200);
      expect(calls).toHaveLength(1);
    });

    it("passes text of exactly the maximum through to the service", async () => {
      const calls = recordUpstream([]);

      const res = await search("a".repeat(userSearchMaxLength));

      expect(res.status).toBe(200);
      expect(calls).toHaveLength(1);
    });
  });

  it("answers the standard rejection when signed out", async () => {
    clearTestCookies();
    const calls = recordUpstream([]);

    const res = await search("do");

    expect(res.status).toBe(401);
    expect(await json(res)).toEqual({
      error: "Authentication required",
      code: "session_expired",
    });
    expect(calls).toHaveLength(0);
  });

  describe("when the service answers something unusable", () => {
    it.each([
      ["a row without a realm", [{ id: "dovie", first_name: "D" }]],
      ["a row without an id", [{ realm: "bvbrc", first_name: "D" }]],
      ["an object instead of a list", { id: "dovie", realm: "bvbrc" }],
    ])("answers 502 for %s", async (_label, rows) => {
      recordUpstream(rows);

      const res = await search("do");

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: "The BV-BRC user service returned an invalid response.",
        code: "upstream",
      });
    });

    it("logs what was wrong without the rows' contents", async () => {
      recordUpstream([{ id: "dovie", first_name: "Secret" }]);

      const res = await search("do");

      expect(res.status).toBe(502);
      expect(consoleError).toHaveBeenCalledTimes(1);
      const logged = consoleError.mock.calls[0]?.map(String).join(" ") ?? "";
      expect(logged).toContain("User search failed");
      expect(logged).toContain("realm");
      expect(logged).not.toContain("dovie");
      expect(logged).not.toContain("Secret");
    });

    it("answers 502 for a body that is not JSON", async () => {
      upstreamAnswers(() => new HttpResponse("not json", { status: 200 }));

      const res = await search("do");

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: "The BV-BRC user service returned an invalid response.",
        code: "upstream",
      });
    });
  });

  describe("when the user service fails", () => {
    it("answers a connect timeout as 504 naming the service", async () => {
      upstreamAnswers(() => {
        throw connectTimeout();
      });

      const res = await search("do");

      expect(res.status).toBe(504);
      expect(await json(res)).toEqual({
        error:
          "The BV-BRC user service did not respond (connection timed out after 10 s).",
        code: "upstream",
      });
    });

    it("answers a service that never responds as 504 once its budget is spent", async () => {
      shortenTimeouts();
      upstreamAnswers(neverRespond);

      const res = await search("do");

      expect(res.status).toBe(504);
      expect(await json(res)).toEqual({
        error: "The BV-BRC user service did not respond (timed out after 10 s).",
        code: "upstream",
      });
    });

    it("answers a body that outlasts the budget as 504", async () => {
      shortenTimeouts();
      upstreamAnswers(stalledBodyUntilAborted);

      const res = await search("do");

      expect(res.status).toBe(504);
      expect(await json(res)).toEqual({
        error: "The BV-BRC user service did not respond (timed out).",
        code: "upstream",
      });
    });

    it("answers a refused connection as 502", async () => {
      upstreamAnswers(() => {
        throw connectionRefused();
      });

      const res = await search("do");

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: "Could not reach the BV-BRC user service: connection refused.",
        code: "upstream",
      });
    });

    it("describes a maintenance page by its status and title, never the HTML", async () => {
      upstreamAnswers(() => maintenancePage());

      const res = await search("do");

      expect(res.status).toBe(503);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({
        error: `The BV-BRC user service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
        code: "upstream",
      });
      expect(text).not.toContain("<");
    });

    it("answers an upstream 500 page as 502", async () => {
      upstreamAnswers(() => maintenancePage(500));

      const res = await search("do");

      expect(res.status).toBe(502);
      expect(await json(res)).toEqual({
        error: `The BV-BRC user service is unavailable (HTTP 500 Internal Server Error: ${maintenanceSummary}).`,
        code: "upstream",
      });
    });

    it("keeps an upstream 401 as 401 with the service's reason", async () => {
      upstreamAnswers(
        () =>
          new HttpResponse("Invalid token", {
            status: 401,
            statusText: "Unauthorized",
          }),
      );

      const res = await search("do");

      expect(res.status).toBe(401);
      expect(await json(res)).toEqual({
        error:
          "The BV-BRC user service rejected the request (HTTP 401 Unauthorized: Invalid token).",
        code: "unauthenticated",
      });
    });

    it("never puts a configuration error's env var name in the body", async () => {
      recordUpstream([]);
      delete process.env.USER_URL;

      const res = await search("do");

      expect(res.status).toBe(500);
      const text = await res.text();
      expect(text).not.toContain("USER_URL");
      expect(JSON.parse(text)).toEqual({
        error: "Internal server error",
        code: "unknown",
      });
    });
  });
});
