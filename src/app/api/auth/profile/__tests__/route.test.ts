// `server-only` throws outside Next's bundler; route.ts imports profile-settings.ts, which uses it.
vi.mock("server-only", () => ({}));

import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { connectionRefused } from "@/test-helpers/upstream-failures";
import {
  clearTestCookies,
  mockNextRequest,
  setTestSession,
  testCookieStore,
} from "@/test-helpers/api-route-helpers";
import { getCurrentUser } from "@/lib/auth/server/actions";
import { GET, POST } from "../route";
const userUrl = "http://mock-user-url";

const validProfile = {
  id: "user1",
  l_id: "user1",
  email: "test@example.com",
  email_verified: true,
  first_name: "Test",
  last_name: "User",
  creation_date: "",
  last_login: "",
  organisms: "",
  reverification: false,
  source: "test",
};

beforeEach(() => {
  process.env.USER_URL = userUrl;
});

afterEach(() => {
  delete process.env.USER_URL;
});

function setAuthCookies(token: string, userId: string) {
  setTestSession({ token, userId });
}

describe("GET /api/auth/profile", () => {
  it("returns 401 when not authenticated", async () => {
    clearTestCookies();

    const response = await GET(mockNextRequest(), {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(401);
    expect(data.error).toBe("Authentication required");
  });

  it("returns profile data when authenticated", async () => {
    setAuthCookies("tok", "user1");

    server.use(
      http.get(`${userUrl}/user1`, () => HttpResponse.json(validProfile)),
    );

    const response = await GET(mockNextRequest(), {});
    const data = (await response.json()) as typeof validProfile;

    expect(response.status).toBe(200);
    expect(data).toEqual(validProfile);
  });

  it("passes encoded userId in the URL", async () => {
    setAuthCookies("tok", "user@realm.org");

    let capturedUrl: string | null = null;
    server.use(
      http.get(`${userUrl}/:userId`, ({ request }) => {
        capturedUrl = request.url;
        return HttpResponse.json({});
      }),
    );

    await GET(mockNextRequest(), {});

    expect(capturedUrl).toBe(`${userUrl}/user%40realm.org`);
  });

  it("returns upstream status when fetch fails", async () => {
    setAuthCookies("tok", "user1");

    server.use(
      http.get(
        `${userUrl}/user1`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );

    const response = await GET(mockNextRequest(), {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(404);
    expect(data.error).toBe("Profile lookup failed");
  });

  it("returns 502 when the upstream request fails", async () => {
    setAuthCookies("tok", "user1");

    server.use(
      http.get(`${userUrl}/user1`, () => {
        throw connectionRefused();
      }),
    );

    const response = await GET(mockNextRequest(), {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(502);
    expect(data.error).toBe("Could not reach the BV-BRC profile service: connection refused.");
  });
});

describe("POST /api/auth/profile", () => {
  it("returns 401 when not authenticated", async () => {
    clearTestCookies();

    const request = mockNextRequest({
      method: "POST",
      body: [{ op: "replace", path: "/email", value: "new@example.com" }],
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(401);
    expect(data.error).toBe("Authentication required");
  });

  it("forwards JSON Patch body to upstream", async () => {
    setAuthCookies("the-token", "user1");

    const patchOps = [
      { op: "replace", path: "/email", value: "new@example.com" },
    ];
    let capturedBody: string | null = null;
    let capturedContentType: string | null = null;
    let capturedAuthorization: string | null = null;

    server.use(
      http.post(`${userUrl}/user1`, async ({ request }) => {
        capturedBody = await request.text();
        capturedContentType = request.headers.get("Content-Type");
        capturedAuthorization = request.headers.get("Authorization");
        return HttpResponse.json({ success: true });
      }),
    );

    const request = mockNextRequest({
      method: "POST",
      body: patchOps,
    });

    const response = await POST(request, {});

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(capturedBody).toBe(JSON.stringify(patchOps));
    expect(capturedContentType).toBe("application/json-patch+json");
    expect(capturedAuthorization).toBe("the-token");
  });

  it("makes the next getCurrentUser() read the saved profile, not the cached one", async () => {
    setAuthCookies("the-token", "user1");
    let storedProfile = validProfile;
    let profileReads = 0;
    server.use(
      http.get(`${userUrl}/user1`, () => {
        profileReads += 1;
        return HttpResponse.json(storedProfile);
      }),
      http.post(`${userUrl}/user1`, () => {
        storedProfile = { ...storedProfile, first_name: "Renamed" };
        return HttpResponse.json({ success: true });
      }),
    );
    await getCurrentUser();
    await expect(getCurrentUser()).resolves.toMatchObject({
      first_name: "Test",
    });
    expect(profileReads).toBe(1);

    const response = await POST(
      mockNextRequest({
        method: "POST",
        body: [{ op: "replace", path: "/first_name", value: "Renamed" }],
      }),
      {},
    );

    expect(response.status).toBe(200);
    await expect(getCurrentUser()).resolves.toMatchObject({
      first_name: "Renamed",
    });
    expect(profileReads).toBe(2);
  });

  it.each([
    { name: "a non-array body", body: {} },
    {
      name: "an unsupported operation",
      body: [{ op: "remove", path: "/email" }],
    },
    {
      name: "an unsupported path",
      body: [{ op: "replace", path: "/roles", value: "admin" }],
    },
    {
      name: "an invalid string value",
      body: [{ op: "replace", path: "/email", value: 1 }],
    },
    {
      name: "invalid settings",
      body: [{ op: "replace", path: "/settings", value: { unknown: true } }],
    },
  ])("returns 400 for $name", async ({ body }) => {
    setAuthCookies("the-token", "user1");
    const response = await POST(mockNextRequest({ method: "POST", body }), {});

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      code: "validation",
    });
  });

  it("returns 400 for malformed JSON", async () => {
    setAuthCookies("the-token", "user1");
    const response = await POST(
      mockNextRequest({ method: "POST", rawBody: "{" }),
      {},
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "Malformed JSON",
      code: "validation",
    });
  });

  it("returns upstream status when upstream fails", async () => {
    setAuthCookies("the-token", "user1");

    server.use(
      http.post(
        `${userUrl}/user1`,
        () => new HttpResponse("Bad Request", { status: 400 }),
      ),
    );

    const request = mockNextRequest({
      method: "POST",
      body: [{ op: "replace", path: "/email", value: "bad" }],
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data.error).toBe("Failed to update profile");
  });

  it("returns 502 when the upstream request fails", async () => {
    setAuthCookies("the-token", "user1");

    server.use(
      http.post(`${userUrl}/user1`, () => {
        throw connectionRefused();
      }),
    );

    const request = mockNextRequest({
      method: "POST",
      body: [{ op: "replace", path: "/email", value: "new@example.com" }],
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(502);
    expect(data.error).toBe("Could not reach the BV-BRC profile service: connection refused.");
  });

  it("sets only the changed settings key, leaving the service's other keys alone", async () => {
    setAuthCookies("the-token", "user1");
    let upstreamBody: unknown = null;
    server.use(
      http.get(`${userUrl}/user1`, () =>
        HttpResponse.json({
          ...validProfile,
          settings: { default_job_folder: "/old", legacy_key: "keep" },
        }),
      ),
      http.post(`${userUrl}/user1`, async ({ request }) => {
        upstreamBody = await request.json();
        return HttpResponse.json({ success: true });
      }),
    );

    const response = await POST(
      mockNextRequest({
        method: "POST",
        body: [
          {
            op: "replace",
            path: "/settings",
            value: { default_job_folder: "/new" },
          },
        ],
      }),
      {},
    );

    expect(response.status).toBe(200);
    expect(upstreamBody).toStrictEqual([
      { op: "add", path: "/settings/default_job_folder", value: "/new" },
    ]);
  });

  it("does not write settings when the stored profile cannot be read", async () => {
    setAuthCookies("the-token", "user1");
    const upstreamPost = vi.fn();
    server.use(
      http.get(`${userUrl}/user1`, () =>
        HttpResponse.json({ message: "down" }, { status: 503 }),
      ),
      http.post(`${userUrl}/user1`, () => {
        upstreamPost();
        return HttpResponse.json({ success: true });
      }),
    );
    const response = await POST(
      mockNextRequest({
        method: "POST",
        body: [
          {
            op: "replace",
            path: "/settings",
            value: { default_job_folder: "/x" },
          },
        ],
      }),
      {},
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toStrictEqual({
      error:
        "The BV-BRC profile service is unavailable (HTTP 503 Service Unavailable: down).",
      code: "upstream",
    });
    expect(upstreamPost).not.toHaveBeenCalled();
  });

  it("ends the session and does not write when the stored profile read is unauthorized", async () => {
    setAuthCookies("the-token", "user1");
    const upstreamPost = vi.fn();
    server.use(
      http.get(
        `${userUrl}/user1`,
        () => new HttpResponse(null, { status: 401 }),
      ),
      http.post(`${userUrl}/user1`, () => {
        upstreamPost();
        return HttpResponse.json({ success: true });
      }),
    );

    const response = await POST(
      mockNextRequest({
        method: "POST",
        body: [
          {
            op: "replace",
            path: "/settings",
            value: { default_job_folder: "/x" },
          },
        ],
      }),
      {},
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toStrictEqual({
      error: "Profile lookup failed",
      code: "session_expired",
    });
    expect(testCookieStore.get("bvbrc_token")).toBeUndefined();
    expect(upstreamPost).not.toHaveBeenCalled();
  });
});

function serveStoredProfile() {
  let storedProfile = validProfile;
  let profileReads = 0;
  server.use(
    http.get(`${userUrl}/user1`, () => {
      profileReads += 1;
      return HttpResponse.json(storedProfile);
    }),
    http.post(`${userUrl}/user1`, () => {
      storedProfile = { ...storedProfile, first_name: "Renamed" };
      return HttpResponse.json({ success: true });
    }),
  );
  return { reads: () => profileReads };
}

const renameRequest = () =>
  mockNextRequest({
    method: "POST",
    body: [{ op: "replace", path: "/first_name", value: "Renamed" }],
  });

describe("profile cache", () => {
  it("cold visit: one upstream read for the layout and the GET", async () => {
    setAuthCookies("the-token", "user1");
    const { reads } = serveStoredProfile();

    await getCurrentUser();
    const response = await GET(mockNextRequest(), {});

    expect(response.status).toBe(200);
    expect(reads()).toBe(1);
  });

  it("warm visit: the GET reads nothing upstream", async () => {
    setAuthCookies("the-token", "user1");
    const { reads } = serveStoredProfile();
    await getCurrentUser();
    expect(reads()).toBe(1);

    await getCurrentUser();
    await GET(mockNextRequest(), {});

    expect(reads()).toBe(1);
  });

  it("serves the same JSON from the cache as from upstream", async () => {
    setAuthCookies("the-token", "user1");
    const { reads } = serveStoredProfile();

    const first = (await (await GET(mockNextRequest(), {})).json()) as unknown;
    const second = (await (await GET(mockNextRequest(), {})).json()) as unknown;

    expect(second).toEqual(first);
    expect(first).toEqual(validProfile);
    expect(reads()).toBe(1);
  });

  it("profile save: POST, then GET, then getCurrentUser cost one read", async () => {
    setAuthCookies("the-token", "user1");
    const { reads } = serveStoredProfile();
    await getCurrentUser();
    const before = reads();

    await POST(renameRequest(), {});
    const refetched = await GET(mockNextRequest(), {});
    await expect(getCurrentUser()).resolves.toMatchObject({
      first_name: "Renamed",
    });

    await expect(refetched.json()).resolves.toMatchObject({
      first_name: "Renamed",
    });
    expect(reads() - before).toBe(1);
  });

  it("preferences save: the merge read plus one GET, then getCurrentUser hits", async () => {
    setAuthCookies("the-token", "user1");
    const { reads } = serveStoredProfile();
    await getCurrentUser();
    const before = reads();

    await POST(
      mockNextRequest({
        method: "POST",
        body: [
          {
            op: "add",
            path: "/settings",
            value: { default_job_folder: "/user1/home/Jobs" },
          },
        ],
      }),
      {},
    );
    await GET(mockNextRequest(), {});
    await getCurrentUser();

    expect(reads() - before).toBe(2);
  });

  it("does not cache a failed GET", async () => {
    setAuthCookies("the-token", "user1");
    let reads = 0;
    server.use(
      http.get(`${userUrl}/user1`, () => {
        reads += 1;
        return reads === 1
          ? new HttpResponse(null, { status: 404 })
          : HttpResponse.json(validProfile);
      }),
    );

    expect((await GET(mockNextRequest(), {})).status).toBe(404);
    expect((await GET(mockNextRequest(), {})).status).toBe(200);
    expect(reads).toBe(2);
  });

  it("a save landing while a GET is in flight cannot re-store the stale profile", async () => {
    setAuthCookies("the-token", "user1");
    let storedProfile = validProfile;
    let reads = 0;
    const readArrived = Promise.withResolvers<undefined>();
    const releaseRead = Promise.withResolvers<undefined>();
    server.use(
      http.get(`${userUrl}/user1`, async () => {
        reads += 1;
        const answer = storedProfile; // the profile as it was before the save
        if (reads === 1) {
          readArrived.resolve(undefined);
          await releaseRead.promise;
        }
        return HttpResponse.json(answer);
      }),
      http.post(`${userUrl}/user1`, () => {
        storedProfile = { ...storedProfile, first_name: "Renamed" };
        return HttpResponse.json({ success: true });
      }),
    );

    const pendingGet = GET(mockNextRequest(), {});
    await readArrived.promise;
    await POST(renameRequest(), {});
    releaseRead.resolve(undefined);
    await expect((await pendingGet).json()).resolves.toMatchObject({
      first_name: "Test",
    });

    const next = await GET(mockNextRequest(), {});
    await expect(next.json()).resolves.toMatchObject({
      first_name: "Renamed",
    });
    expect(reads).toBe(2);
  });

  it("forgets the cached profile when the write fails, since it may have landed", async () => {
    setAuthCookies("the-token", "user1");
    let reads = 0;
    server.use(
      http.get(`${userUrl}/user1`, () => {
        reads += 1;
        return HttpResponse.json(validProfile);
      }),
      http.post(
        `${userUrl}/user1`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    await getCurrentUser();

    const failed = await POST(renameRequest(), {});
    expect(failed.status).toBe(500);
    await expect(failed.json()).resolves.toStrictEqual({
      error:
        "The BV-BRC profile service is unavailable (HTTP 500 Internal Server Error).",
      code: "upstream",
    });
    await GET(mockNextRequest(), {});

    expect(reads).toBe(2);
  });

  it("a GET while the write is in flight does not leave the old profile cached", async () => {
    setAuthCookies("the-token", "user1");
    let storedProfile = validProfile;
    let reads = 0;
    const postArrived = Promise.withResolvers<undefined>();
    const releasePost = Promise.withResolvers<undefined>();
    server.use(
      http.get(`${userUrl}/user1`, () => {
        reads += 1;
        return HttpResponse.json(storedProfile);
      }),
      http.post(`${userUrl}/user1`, async () => {
        postArrived.resolve(undefined);
        await releasePost.promise;
        storedProfile = { ...storedProfile, first_name: "Renamed" };
        return HttpResponse.json({ success: true });
      }),
    );
    await getCurrentUser();
    expect(reads).toBe(1);

    const pendingPost = POST(renameRequest(), {});
    await postArrived.promise;
    // The write has not landed. A GET here must not store the old profile,
    // which it would if the route forgot the cache before the write.
    const midWrite = await GET(mockNextRequest(), {});
    await expect(midWrite.json()).resolves.toMatchObject({
      first_name: "Test",
    });
    releasePost.resolve(undefined);
    expect((await pendingPost).status).toBe(200);

    const next = await GET(mockNextRequest(), {});
    await expect(next.json()).resolves.toMatchObject({
      first_name: "Renamed",
    });
  });
});
