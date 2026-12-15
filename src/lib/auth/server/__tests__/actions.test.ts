import { http, HttpResponse } from "msw";
import type { UserProfile } from "@/lib/auth/types";
import {
  testCookieOptions,
  testCookieStore,
} from "@/test-helpers/api-route-helpers";
import { jsonRpcError, jsonRpcHandler } from "@/test-helpers/jsonrpc";
import { server } from "@/test-helpers/msw-server";
import {
  maintenancePage,
  maintenanceSummary,
} from "@/test-helpers/upstream-failures";
import {
  changePassword,
  exitImpersonation,
  requestPasswordReset,
  sendVerificationEmail,
  signIn,
  signOut,
  signUp,
  startImpersonation,
  verifyEmailToken,
} from "../actions";

// The real identity adapter and session code run here: the BV-BRC services
// answer through MSW, and the cookies the user ends up with are read back from
// the shared test cookie store.

const userAuthUrl = "https://auth.test/authenticate";
const userUrl = "https://user.test/user";
const userRegisterUrl = "https://auth.test/register";
const passwordResetUrl = "https://auth.test/reset";
const verificationUrl = "https://auth.test/verify";
const workspaceUrl = "https://workspace.test/Workspace";

const adminToken = "un=admin-id@bvbrc|admin-sig";
const targetToken = "un=target-id@patricbrc.org|target-sig";

const sessionCookies = ["bvbrc_token", "bvbrc_user_id", "bvbrc_realm"];
const backupCookies = [
  "bvbrc_su_original_token",
  "bvbrc_su_original_user_id",
  "bvbrc_su_original_realm",
];
const vestigialProfileCookie = "bvbrc_user_profile";

const adminSession = {
  bvbrc_token: adminToken,
  bvbrc_user_id: "admin-id",
  bvbrc_realm: "bvbrc",
};
const targetSession = {
  bvbrc_token: targetToken,
  bvbrc_user_id: "target-id",
  bvbrc_realm: "patricbrc.org",
};
const adminBackup = {
  bvbrc_su_original_token: adminToken,
  bvbrc_su_original_user_id: "admin-id",
  bvbrc_su_original_realm: "bvbrc",
};
/** An admin impersonating the target: the target's session, the admin's backup. */
const impersonating = { ...targetSession, ...adminBackup };

const profile = (partial: Partial<UserProfile> = {}): UserProfile => ({
  id: "canonical-id",
  l_id: "alice",
  email: "alice@example.com",
  email_verified: true,
  first_name: "Alice",
  last_name: "User",
  creation_date: "",
  last_login: "",
  organisms: "",
  reverification: false,
  source: "test",
  ...partial,
});
const adminProfile = profile({ id: "admin-id", l_id: "admin", roles: ["admin"] });
const targetProfile = profile({ id: "target-id", l_id: "target" });

/** Every identity-service request, in order, as `<operation> <detail>`. */
let upstreamCalls: string[];

/** Puts cookies in the jar as the browser would send them; seeding is not a write. */
function seedCookies(jar: Record<string, string>): void {
  for (const [name, value] of Object.entries(jar)) {
    testCookieStore.set(name, value);
  }
  testCookieStore.set.mockClear();
}

/** The auth cookies the user holds now. */
function cookieJar(): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const name of [
    ...sessionCookies,
    ...backupCookies,
    vestigialProfileCookie,
  ]) {
    const value = testCookieStore.get(name)?.value;
    if (value !== undefined) jar[name] = value;
  }
  return jar;
}

/** The expiry the session cookies were written with, in ms. */
function sessionCookieExpiry(): number | undefined {
  const expires = testCookieOptions("bvbrc_token")?.expires;
  return expires instanceof Date ? expires.getTime() : undefined;
}

function expectClearedByResponse(names: string[]): void {
  for (const name of names) {
    expect(testCookieOptions(name), name).toMatchObject({ maxAge: 0 });
  }
}

interface ProfileAnswer {
  userId: string;
  token: string;
  answer: UserProfile | (() => Response);
}

/**
 * Answers `GET USER_URL/<id>` for the listed id and token pairs; any other
 * lookup is a 401, so a lookup with the wrong id or token fails the case.
 */
function serveProfiles(...answers: ProfileAnswer[]): void {
  server.use(
    http.get(`${userUrl}/:userId`, ({ params, request }) => {
      const userId = String(params.userId);
      const token = request.headers.get("Authorization");
      upstreamCalls.push(`profile ${userId}`);
      const match = answers.find(
        (entry) => entry.userId === userId && entry.token === token,
      );
      if (!match) return new HttpResponse(null, { status: 401 });
      return typeof match.answer === "function"
        ? match.answer()
        : HttpResponse.json(match.answer);
    }),
  );
}

function serveSignIn(token: string): void {
  server.use(
    http.post(userAuthUrl, () => {
      upstreamCalls.push("authenticate");
      return new HttpResponse(token);
    }),
  );
}

/** Answers `sulogin` and returns the form bodies it received. */
function serveSuLogin(answer: () => Response): Record<string, string>[] {
  const forms: Record<string, string>[] = [];
  server.use(
    http.post(`${userAuthUrl}/sulogin`, async ({ request }) => {
      upstreamCalls.push("sulogin");
      forms.push(Object.fromEntries(new URLSearchParams(await request.text())));
      return answer();
    }),
  );
  return forms;
}

interface SentRequest {
  authorization: string | null;
  payload: unknown;
}

/** Answers a JSON POST and returns what it received. */
function servePost(url: string, answer: () => Response): SentRequest[] {
  const sent: SentRequest[] = [];
  server.use(
    http.post(url, async ({ request }) => {
      upstreamCalls.push(`post ${url}`);
      const text = await request.text();
      sent.push({
        authorization: request.headers.get("Authorization"),
        payload: request.headers
          .get("Content-Type")
          ?.includes("x-www-form-urlencoded")
          ? Object.fromEntries(new URLSearchParams(text))
          : (JSON.parse(text) as unknown),
      });
      return answer();
    }),
  );
  return sent;
}

beforeEach(() => {
  process.env.USER_AUTH_URL = userAuthUrl;
  process.env.USER_URL = userUrl;
  process.env.USER_REGISTER_URL = userRegisterUrl;
  process.env.USER_PASSWORD_RESET_URL = passwordResetUrl;
  process.env.USER_VERIFICATION_URL = verificationUrl;
  process.env.WORKSPACE_API_URL = workspaceUrl;
  process.env.APP_BASE_URL = "https://dxkb.test";
  upstreamCalls = [];
});

afterEach(() => {
  delete process.env.USER_AUTH_URL;
  delete process.env.USER_URL;
  delete process.env.USER_REGISTER_URL;
  delete process.env.USER_PASSWORD_RESET_URL;
  delete process.env.USER_VERIFICATION_URL;
  delete process.env.WORKSPACE_API_URL;
  delete process.env.APP_BASE_URL;
});

describe("auth actions", () => {
  it("validates profile before writing and stores its canonical id", async () => {
    const token = "un=alice@bvbrc|alice-sig";
    serveSignIn(token);
    serveProfiles({ userId: "submitted", token, answer: profile() });

    const result = await signIn({ username: "submitted", password: "pw" });

    expect(upstreamCalls).toEqual(["authenticate", "profile submitted"]);
    expect(cookieJar()).toEqual({
      bvbrc_token: token,
      bvbrc_user_id: "canonical-id",
      bvbrc_realm: "bvbrc",
    });
    expect(result).toMatchObject({
      data: {
        expiresAt: sessionCookieExpiry(),
        user: { id: "canonical-id", username: "alice" },
      },
      error: null,
    });
    expect(result.data?.user).not.toHaveProperty("token");
  });

  it("carries settings.default_job_folder on the user, omitting it when unset or empty", async () => {
    const token = "un=alice@bvbrc|alice-sig";
    serveSignIn(token);
    serveProfiles({
      userId: "u",
      token,
      answer: profile({
        settings: { default_job_folder: "/alice@realm/home" },
      }),
    });
    const withFolder = await signIn({ username: "u", password: "p" });
    expect(withFolder.data?.user.defaultJobFolder).toBe("/alice@realm/home");

    for (const settings of [
      undefined,
      {},
      { default_job_folder: "" },
      { default_job_folder: 42 as unknown as string },
    ]) {
      serveProfiles({ userId: "u", token, answer: profile({ settings }) });
      const result = await signIn({ username: "u", password: "p" });
      expect(result.data?.user).toMatchObject({ id: "canonical-id" });
      expect(result.data?.user).not.toHaveProperty("defaultJobFolder");
    }
  });

  it("does not create a partial session during profile outage", async () => {
    const token = "un=alice@bvbrc|alice-sig";
    serveSignIn(token);
    serveProfiles({ userId: "u", token, answer: () => maintenancePage() });

    const result = await signIn({ username: "u", password: "p" });

    expect(result.error).toMatchObject({
      code: "service_unavailable",
      status: 503,
    });
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual({});
  });

  it("rejects nested impersonation before touching the current session", async () => {
    seedCookies(impersonating);
    // An admin target, so only the nested-impersonation guard stops a switch.
    serveProfiles({
      userId: "target-id",
      token: targetToken,
      answer: profile({ id: "target-id", roles: ["admin"] }),
    });
    serveSuLogin(() => new HttpResponse("other-token"));

    const result = await startImpersonation("other", "pw");

    expect(result.error).toMatchObject({ code: "conflict", status: 409 });
    expect(upstreamCalls).toEqual([]);
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual(impersonating);
  });

  it("refuses a signed-in non-admin with 403 before calling sulogin", async () => {
    seedCookies(adminSession);
    serveProfiles({
      userId: "admin-id",
      token: adminToken,
      answer: profile({ id: "admin-id", l_id: "admin", roles: ["user"] }),
    });
    const forms = serveSuLogin(() => new HttpResponse(targetToken));

    const result = await startImpersonation("target", "pw");

    expect(result.error).toMatchObject({
      code: "forbidden",
      status: 403,
      message: "Admin role required",
    });
    expect(forms).toEqual([]);
    expect(upstreamCalls).toEqual(["profile admin-id"]);
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual(adminSession);
  });

  it("resolves the target canonical id before switching cookies", async () => {
    seedCookies(adminSession);
    serveProfiles(
      { userId: "admin-id", token: adminToken, answer: adminProfile },
      { userId: "submitted-target", token: targetToken, answer: targetProfile },
    );
    const forms = serveSuLogin(() => new HttpResponse(targetToken));

    const result = await startImpersonation("submitted-target", "pw");

    expect(forms).toEqual([
      { targetUser: "submitted-target", password: "pw", username: "admin-id" },
    ]);
    expect(upstreamCalls).toEqual([
      "profile admin-id",
      "sulogin",
      "profile submitted-target",
    ]);
    expect(cookieJar()).toEqual({ ...targetSession, ...adminBackup });
    expect(result).toMatchObject({
      data: {
        expiresAt: sessionCookieExpiry(),
        user: {
          id: "target-id",
          username: "target",
          realm: "patricbrc.org",
          isImpersonating: true,
          originalUsername: "admin-id",
        },
      },
      error: null,
    });
  });

  it.each([
    { provisioned: true },
    { provisioned: false },
  ])(
    "signs up with canonical identity when workspace provisioned=$provisioned",
    async ({ provisioned }) => {
      const signupToken = "un=alice@bvbrc|signup-sig";
      const homePath = "/canonical-id@bvbrc/home/";
      server.use(
        http.post(userRegisterUrl, () => new HttpResponse(signupToken)),
      );
      serveProfiles({ userId: "submitted", token: signupToken, answer: profile() });
      const workspace = jsonRpcHandler(workspaceUrl, {
        "Workspace.ls": provisioned
          ? jsonRpcError(`_ERROR_User lacks permission to ${homePath}_ERROR_`)
          : jsonRpcError("workspace down"),
        "Workspace.create": [[]],
      });
      server.use(workspace.handler);

      const result = await signUp({
        username: "submitted",
        email: "alice@example.com",
        first_name: "Alice",
        last_name: "User",
        password: "pw",
        password_repeat: "pw",
      });

      expect(cookieJar()).toEqual({
        bvbrc_token: signupToken,
        bvbrc_user_id: "canonical-id",
        bvbrc_realm: "bvbrc",
      });
      expect(result).toMatchObject({
        data: {
          expiresAt: sessionCookieExpiry(),
          user: { id: "canonical-id", username: "alice" },
        },
        error: null,
      });
      // The home is provisioned for the canonical id, with the new token.
      expect(workspace.calls[0]).toMatchObject({
        method: "Workspace.ls",
        params: [{ paths: [homePath] }],
      });
      for (const call of workspace.calls) {
        expect(call.headers.get("Authorization")).toBe(signupToken);
      }
      expect(workspace.calls.map((call) => call.method)).toEqual(
        provisioned
          ? ["Workspace.ls", "Workspace.create", "Workspace.create"]
          : ["Workspace.ls"],
      );
      const provisioningFailures = vi
        .mocked(console.error)
        .mock.calls.filter(
          ([message]) => message === "Failed to provision workspace for new user",
        );
      expect(provisioningFailures).toHaveLength(provisioned ? 0 : 1);
    },
  );

  it("signs out by clearing the current session and SU backup together", async () => {
    seedCookies({ ...impersonating, [vestigialProfileCookie]: "legacy" });

    await expect(signOut()).resolves.toEqual({ data: undefined, error: null });

    expect(cookieJar()).toEqual({});
    expectClearedByResponse([
      ...sessionCookies,
      ...backupCookies,
      vestigialProfileCookie,
    ]);
  });

  it.each([
    {
      name: "target token failure",
      suLogin: () => HttpResponse.json({ error: "rejected" }, { status: 401 }),
      targetAnswer: targetProfile,
      code: "invalid_credentials",
    },
    {
      name: "target profile failure",
      suLogin: () => new HttpResponse(targetToken),
      targetAnswer: () => maintenancePage(),
      code: "service_unavailable",
    },
  ])("preserves the admin session and backup on $name", async (testCase) => {
    seedCookies(adminSession);
    serveProfiles(
      { userId: "admin-id", token: adminToken, answer: adminProfile },
      { userId: "target", token: targetToken, answer: testCase.targetAnswer },
    );
    serveSuLogin(testCase.suLogin);

    expect((await startImpersonation("target", "pw")).error?.code).toBe(
      testCase.code,
    );
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual(adminSession);
  });

  it("marks only a rejected admin session as expired", async () => {
    seedCookies(adminSession);
    serveProfiles({
      userId: "admin-id",
      token: adminToken,
      answer: () => HttpResponse.json({ error: "expired" }, { status: 401 }),
    });

    await expect(startImpersonation("target", "pw")).resolves.toMatchObject({
      data: null,
      error: { code: "unauthorized", sessionExpired: true },
    });
    expect(upstreamCalls).toEqual(["profile admin-id"]);
    expect(cookieJar()).toEqual({});
    expectClearedByResponse(sessionCookies);
  });

  it("propagates an admin profile outage without clearing the session", async () => {
    seedCookies(adminSession);
    serveProfiles({
      userId: "admin-id",
      token: adminToken,
      answer: () => maintenancePage(),
    });

    const result = await startImpersonation("target", "pw");

    expect(result).toEqual({
      data: null,
      error: {
        code: "service_unavailable",
        status: 503,
        message: `The BV-BRC profile service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
      },
    });
    expect(upstreamCalls).toEqual(["profile admin-id"]);
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual(adminSession);
  });

  it("clears the SU backup when switching the active session fails", async () => {
    seedCookies(adminSession);
    serveProfiles(
      { userId: "admin-id", token: adminToken, answer: adminProfile },
      { userId: "target", token: targetToken, answer: targetProfile },
    );
    serveSuLogin(() => new HttpResponse(targetToken));
    // The cookie store refuses the switch to the target's token.
    const writeCookie = testCookieStore.set.getMockImplementation();
    onTestFinished(() => {
      if (writeCookie) testCookieStore.set.mockImplementation(writeCookie);
    });
    testCookieStore.set.mockImplementation((name, value, options) => {
      if (name === "bvbrc_token" && value) {
        throw new Error("cookie write failed");
      }
      writeCookie?.(name, value, options);
    });

    await expect(startImpersonation("target", "pw")).rejects.toThrow(
      "cookie write failed",
    );
    expect(testCookieStore.set).toHaveBeenCalledWith(
      "bvbrc_su_original_token",
      adminToken,
      expect.anything(),
    );
    expect(cookieJar()).toEqual(adminSession);
    expectClearedByResponse(backupCookies);
  });

  it("validates recovery before atomically restoring the SU backup", async () => {
    seedCookies(impersonating);
    serveProfiles({ userId: "admin-id", token: adminToken, answer: adminProfile });

    const result = await exitImpersonation();

    expect(upstreamCalls).toEqual(["profile admin-id"]);
    expect(cookieJar()).toEqual(adminSession);
    expectClearedByResponse(backupCookies);
    expect(result).toMatchObject({
      data: {
        expiresAt: sessionCookieExpiry(),
        user: { id: "admin-id", username: "admin" },
      },
      error: null,
    });
    expect(result.data?.user).not.toHaveProperty("isImpersonating");
  });

  it("preserves the SU backup when recovery profile lookup fails", async () => {
    seedCookies(impersonating);
    serveProfiles({
      userId: "admin-id",
      token: adminToken,
      answer: () => maintenancePage(),
    });

    await expect(exitImpersonation()).resolves.toEqual({
      data: null,
      error: {
        code: "service_unavailable",
        status: 503,
        message: `The BV-BRC profile service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
      },
    });
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual(impersonating);
  });

  it.each([
    {
      name: "password reset",
      invoke: () => requestPasswordReset("alice@example.com"),
      url: passwordResetUrl,
      payload: { email: "alice@example.com" },
    },
    {
      name: "email token verification",
      invoke: () => verifyEmailToken("verification-token", "alice"),
      url: verificationUrl,
      payload: { token: "verification-token", username: "alice" },
    },
  ])("delegates $name without changing session state", async (testCase) => {
    seedCookies(impersonating);
    const sent = servePost(testCase.url, () => new HttpResponse(null));

    await expect(testCase.invoke()).resolves.toEqual({
      data: undefined,
      error: null,
    });
    expect(sent).toEqual([{ authorization: null, payload: testCase.payload }]);
    expect(testCookieStore.set).not.toHaveBeenCalled();
    expect(cookieJar()).toEqual(impersonating);
  });

  const sessionCalls = [
    {
      name: "verification email",
      service: "verification",
      invoke: () => sendVerificationEmail(),
      serve: (answer: () => Response): (() => SentRequest[]) => {
        const sent = servePost(verificationUrl, answer);
        return () => sent;
      },
      payload: { id: "target-id" },
    },
    {
      name: "password change",
      service: "password",
      invoke: () => changePassword("old", "new"),
      serve: (answer: () => Response): (() => SentRequest[]) => {
        const { handler, calls } = jsonRpcHandler(`${userUrl}/`, {
          setPassword: () => answer(),
        });
        server.use(handler);
        return () =>
          calls.map((call) => ({
            authorization: call.headers.get("Authorization"),
            payload: { method: call.method, params: call.params },
          }));
      },
      payload: { method: "setPassword", params: ["target-id", "old", "new"] },
    },
  ];

  it.each(sessionCalls)(
    "delegates $name and clears only an unauthorized current session",
    async (testCase) => {
      seedCookies(impersonating);
      const sent = testCase.serve(() =>
        HttpResponse.json({ error: "expired" }, { status: 401 }),
      );

      await expect(testCase.invoke()).resolves.toMatchObject({
        data: null,
        error: { code: "unauthorized", status: 401 },
      });
      expect(sent()).toEqual([
        { authorization: targetToken, payload: testCase.payload },
      ]);
      expect(cookieJar()).toEqual(adminBackup);
      expectClearedByResponse(sessionCookies);
    },
  );

  it.each(sessionCalls)(
    "preserves the current session on delegated outages ($name)",
    async (testCase) => {
      seedCookies(impersonating);
      testCase.serve(() => maintenancePage());

      await expect(testCase.invoke()).resolves.toEqual({
        data: null,
        error: {
          code: "service_unavailable",
          status: 503,
          message: `The BV-BRC ${testCase.service} service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
        },
      });
      expect(testCookieStore.set).not.toHaveBeenCalled();
      expect(cookieJar()).toEqual(impersonating);
    },
  );
});
