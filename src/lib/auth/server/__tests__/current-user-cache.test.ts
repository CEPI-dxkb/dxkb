import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import {
  setTestSession,
  testCookieStore,
} from "@/test-helpers/api-route-helpers";
import {
  exitImpersonation,
  getCurrentProfile,
  getCurrentUser,
  signIn,
  signOut,
  startImpersonation,
  verifyEmailToken,
} from "../actions";
import { forgetProfile } from "../profile-cache";

// React's `cache()` memoizes only inside a server render, so two calls here
// stand in for two requests.

const userUrl = "http://mock-user-url";
const userAuthUrl = "http://mock-user-auth-url";
const userVerificationUrl = "http://mock-user-verification-url";
const aliceToken = "un=alice@patricbrc.org|alice-sig";
const bobToken = "un=bob@patricbrc.org|bob-sig";

const baseProfile = {
  email_verified: true,
  last_name: "User",
  creation_date: "",
  last_login: "",
  organisms: "",
  reverification: false,
  source: "test",
};
const aliceProfile = {
  ...baseProfile,
  id: "alice@patricbrc.org",
  l_id: "alice",
  email: "alice@example.com",
  first_name: "Alice",
  roles: ["admin"],
};
const bobProfile = {
  ...baseProfile,
  id: "bob@patricbrc.org",
  l_id: "bob",
  email: "bob@example.com",
  first_name: "Bob",
  roles: [],
};

let profileRequests: string[];

function profileFor(userId: string, token: string | null) {
  if (
    token === aliceToken &&
    (userId === aliceProfile.id || userId === "alice")
  ) {
    return aliceProfile;
  }
  if (token === bobToken && (userId === bobProfile.id || userId === "bob")) {
    return bobProfile;
  }
  return null;
}

function serveProfiles(failFirst?: number): void {
  server.use(
    http.get(`${userUrl}/:userId`, ({ params, request }) => {
      const userId = String(params.userId);
      profileRequests.push(userId);
      if (failFirst !== undefined && profileRequests.length === 1) {
        return new HttpResponse(null, { status: failFirst });
      }
      const profile = profileFor(userId, request.headers.get("Authorization"));
      return profile
        ? HttpResponse.json(profile)
        : new HttpResponse(null, { status: 401 });
    }),
  );
}

function signInAsAlice(): void {
  setTestSession({
    token: aliceToken,
    userId: aliceProfile.id,
    realm: "patricbrc.org",
  });
}

beforeEach(() => {
  process.env.USER_URL = userUrl;
  process.env.USER_AUTH_URL = userAuthUrl;
  process.env.USER_VERIFICATION_URL = userVerificationUrl;
  profileRequests = [];
});

afterEach(() => {
  delete process.env.USER_URL;
  delete process.env.USER_AUTH_URL;
  delete process.env.USER_VERIFICATION_URL;
});

describe("getCurrentUser across requests", () => {
  it("answers a second lookup for the same session without the user service", async () => {
    serveProfiles();
    signInAsAlice();

    const first = await getCurrentUser();
    const second = await getCurrentUser();

    expect(first).toMatchObject({ id: aliceProfile.id, username: "alice" });
    expect(second).toEqual(first);
    expect(profileRequests).toEqual([aliceProfile.id]);
  });

  it("keeps the impersonation markers on a cached answer", async () => {
    serveProfiles();
    signInAsAlice();
    testCookieStore.set("bvbrc_su_original_token", "un=admin@bvbrc|sig");
    testCookieStore.set("bvbrc_su_original_user_id", "admin@bvbrc");

    await getCurrentUser();
    await expect(getCurrentUser()).resolves.toMatchObject({
      id: aliceProfile.id,
      isImpersonating: true,
      originalUsername: "admin@bvbrc",
    });
    expect(profileRequests).toHaveLength(1);
  });

  it.each([
    {
      status: 503,
      firstAnswer: expect.objectContaining({
        sessionUnverified: true,
      }) as unknown,
    },
    { status: 401, firstAnswer: null },
  ])(
    "does not cache a failed lookup (HTTP $status)",
    async ({ status, firstAnswer }) => {
      serveProfiles(status);
      signInAsAlice();

      await expect(getCurrentUser()).resolves.toEqual(firstAnswer);
      await expect(getCurrentUser()).resolves.toMatchObject({
        id: aliceProfile.id,
        email: aliceProfile.email,
      });
      expect(profileRequests).toHaveLength(2);
    },
  );

  it("does not store an answer whose token was forgotten while it was in flight", async () => {
    const requestArrived = Promise.withResolvers<undefined>();
    const releaseAnswer = Promise.withResolvers<undefined>();
    server.use(
      http.get(`${userUrl}/:userId`, async ({ params }) => {
        profileRequests.push(String(params.userId));
        if (profileRequests.length === 1) {
          requestArrived.resolve(undefined);
          await releaseAnswer.promise;
        }
        return HttpResponse.json(aliceProfile);
      }),
    );
    signInAsAlice();

    const pending = getCurrentUser();
    await requestArrived.promise;
    forgetProfile(aliceToken);
    releaseAnswer.resolve(undefined);
    await expect(pending).resolves.toMatchObject({ id: aliceProfile.id });

    await getCurrentUser();
    expect(profileRequests).toHaveLength(2);
    await getCurrentUser();
    expect(profileRequests).toHaveLength(2);
  });

  it("asks the user service again after the email is verified", async () => {
    let emailVerified = false;
    server.use(
      http.get(`${userUrl}/:userId`, ({ params }) => {
        profileRequests.push(String(params.userId));
        return HttpResponse.json({
          ...aliceProfile,
          email_verified: emailVerified,
        });
      }),
      http.post(userVerificationUrl, () => {
        emailVerified = true;
        return HttpResponse.json({ success: true });
      }),
    );
    signInAsAlice();
    await expect(getCurrentUser()).resolves.toMatchObject({
      email_verified: false,
    });

    await expect(verifyEmailToken("email-token", "alice")).resolves.toEqual({
      data: undefined,
      error: null,
    });

    await expect(getCurrentUser()).resolves.toMatchObject({
      email_verified: true,
    });
    expect(profileRequests).toHaveLength(2);
  });

  it("asks the user service again after sign-out", async () => {
    serveProfiles();
    signInAsAlice();
    await getCurrentUser();

    await signOut();
    await expect(getCurrentUser()).resolves.toBeNull();
    signInAsAlice();
    await getCurrentUser();

    expect(profileRequests).toHaveLength(2);
  });

  it("seeds the cache with the profile sign-in fetched", async () => {
    serveProfiles();
    server.use(
      http.post(
        userAuthUrl,
        () =>
          new HttpResponse(aliceToken, {
            headers: { Authorization: aliceToken },
          }),
      ),
    );

    await expect(
      signIn({ username: "alice", password: "pw" }),
    ).resolves.toMatchObject({ error: null });
    expect(profileRequests).toEqual(["alice"]);

    await expect(getCurrentUser()).resolves.toMatchObject({
      id: aliceProfile.id,
      username: "alice",
    });
    expect(profileRequests).toEqual(["alice"]);
  });

  it("seeds the impersonated profile, then the restored one", async () => {
    serveProfiles();
    server.use(
      http.post(`${userAuthUrl}/sulogin`, () => new HttpResponse(bobToken)),
    );
    signInAsAlice();

    await expect(startImpersonation("bob", "pw")).resolves.toMatchObject({
      error: null,
    });
    expect(profileRequests).toEqual([aliceProfile.id, "bob"]);
    await expect(getCurrentUser()).resolves.toMatchObject({
      id: bobProfile.id,
      isImpersonating: true,
      originalUsername: aliceProfile.id,
    });
    expect(profileRequests).toHaveLength(2);

    await expect(exitImpersonation()).resolves.toMatchObject({ error: null });
    expect(profileRequests).toHaveLength(3);
    const restored = await getCurrentUser();
    expect(restored).toMatchObject({ id: aliceProfile.id });
    expect(restored).not.toHaveProperty("isImpersonating");
    expect(profileRequests).toHaveLength(3);
  });
});

describe("getCurrentProfile", () => {
  const session = { userId: aliceProfile.id, token: aliceToken };

  it("reads upstream once, then serves the cached profile", async () => {
    serveProfiles();

    await expect(getCurrentProfile(session)).resolves.toMatchObject({
      data: { id: aliceProfile.id },
      error: null,
    });
    await getCurrentProfile(session);

    expect(profileRequests).toHaveLength(1);
  });

  it("shares its cache entry with getCurrentUser in both directions", async () => {
    serveProfiles();
    signInAsAlice();

    await getCurrentUser();
    await getCurrentProfile(session);
    expect(profileRequests).toHaveLength(1);

    forgetProfile(aliceToken);
    await getCurrentProfile(session);
    await getCurrentUser();
    expect(profileRequests).toHaveLength(2);
  });

  it("does not store a failure", async () => {
    serveProfiles(500);

    const failed = await getCurrentProfile(session);
    expect(failed.data).toBeNull();
    expect(failed.error).not.toBeNull();

    await expect(getCurrentProfile(session)).resolves.toMatchObject({
      error: null,
    });
    expect(profileRequests).toHaveLength(2);
  });

  it("does not serve an entry stored for another user id under the same token", async () => {
    serveProfiles();

    await getCurrentProfile(session);
    await getCurrentProfile({ userId: "alice", token: aliceToken });

    expect(profileRequests).toEqual([aliceProfile.id, "alice"]);
  });

  it("does not store an answer whose token was forgotten while it was in flight", async () => {
    const requestArrived = Promise.withResolvers<undefined>();
    const releaseAnswer = Promise.withResolvers<undefined>();
    server.use(
      http.get(`${userUrl}/:userId`, async ({ params }) => {
        profileRequests.push(String(params.userId));
        if (profileRequests.length === 1) {
          requestArrived.resolve(undefined);
          await releaseAnswer.promise;
        }
        return HttpResponse.json(aliceProfile);
      }),
    );

    const pending = getCurrentProfile(session);
    await requestArrived.promise;
    forgetProfile(aliceToken);
    releaseAnswer.resolve(undefined);
    await expect(pending).resolves.toMatchObject({
      data: { id: aliceProfile.id },
    });

    await getCurrentProfile(session);
    expect(profileRequests).toHaveLength(2);
    await getCurrentProfile(session);
    expect(profileRequests).toHaveLength(2);
  });
});
