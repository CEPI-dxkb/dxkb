import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import {
  clearTestCookies,
  mockNextRequest,
  setTestSession,
  testCookieStore,
} from "@/test-helpers/api-route-helpers";
import { POST as signIn } from "../sign-in/email/route";
import { POST as signUp } from "../sign-up/email/route";
import { POST as startSu } from "../su-login/route";

const userAuthUrl = "https://auth.test/sign-in";
const userUrl = "https://user.test/user";
const adminToken = "un=admin@bvbrc|admin-token";

const adminProfile = {
  id: "admin-id",
  l_id: "admin",
  email: "admin@example.com",
  first_name: "Ada",
  last_name: "Admin",
  email_verified: true,
  creation_date: "",
  last_login: "",
  organisms: "",
  reverification: false,
  source: "test",
  roles: ["admin"],
};

function cookie(name: string): string | undefined {
  return testCookieStore.get(name)?.value;
}

beforeEach(() => {
  process.env.USER_AUTH_URL = userAuthUrl;
  process.env.USER_URL = userUrl;

  server.use(
    http.post(
      userAuthUrl,
      () =>
        new HttpResponse(adminToken, {
          headers: { Authorization: adminToken },
        }),
    ),
    http.get(`${userUrl}/:userId`, ({ params, request }) => {
      const token = request.headers.get("Authorization");
      if (
        (params.userId === "admin-id" || params.userId === "admin") &&
        token === adminToken
      ) {
        return HttpResponse.json(adminProfile);
      }
      return new HttpResponse(null, { status: 401 });
    }),
  );
});

afterEach(() => {
  delete process.env.USER_AUTH_URL;
  delete process.env.USER_URL;
  clearTestCookies();
});

describe("auth route lifecycle", () => {
  it("distinguishes an expired admin session from a rejected target token", async () => {
    const missingSessionResponse = await startSu(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3019/api/auth/su-login",
        body: { targetUser: "target", password: "password" },
      }),
      {},
    );
    expect(missingSessionResponse.status).toBe(401);
    await expect(missingSessionResponse.json()).resolves.toMatchObject({
      code: "session_expired",
    });

    setTestSession({ token: adminToken, userId: "admin-id" });
    server.use(
      http.post(`${userAuthUrl}/sulogin`, () =>
        HttpResponse.json(
          { error: "Rejected target credentials" },
          { status: 401 },
        ),
      ),
    );
    const rejectedTargetResponse = await startSu(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3019/api/auth/su-login",
        body: { targetUser: "target", password: "password" },
      }),
      {},
    );
    expect(rejectedTargetResponse.status).toBe(401);
    await expect(rejectedTargetResponse.json()).resolves.toMatchObject({
      code: "unauthenticated",
    });
    expect(cookie("bvbrc_token")).toBe(adminToken);
  });
});

describe("an empty token from the identity service", () => {
  const registerUrl = "https://auth.test/register";

  beforeEach(() => {
    process.env.USER_REGISTER_URL = registerUrl;
    process.env.APP_BASE_URL = "https://dxkb.test";
    // A profile service that accepts any token, so only the empty-token guard
    // stands between the empty token and the session cookies.
    server.use(
      http.get(`${userUrl}/:userId`, () => HttpResponse.json(adminProfile)),
    );
  });

  afterEach(() => {
    delete process.env.USER_REGISTER_URL;
    delete process.env.APP_BASE_URL;
  });

  function sessionCookiesWritten(): string[] {
    return testCookieStore.set.mock.calls
      .map(([name]) => name)
      .filter((name) => name.startsWith("bvbrc_"));
  }

  it.each(["", "  \n"])(
    "refuses a sign-in answered with the body %j and no Authorization header",
    async (answer) => {
      server.use(http.post(userAuthUrl, () => new HttpResponse(answer)));

      const response = await signIn(
        mockNextRequest({
          method: "POST",
          url: "http://localhost:3019/api/auth/sign-in/email",
          body: { username: "admin", password: "password" },
        }),
        {},
      );

      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        error: "Authentication service returned no token",
        code: "upstream",
      });
      expect(sessionCookiesWritten()).toEqual([]);
    },
  );

  it("refuses a registration answered with no token", async () => {
    server.use(http.post(registerUrl, () => new HttpResponse("")));

    const response = await signUp(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3019/api/auth/sign-up/email",
        body: {
          username: "newuser",
          email: "new@example.com",
          password: "password1234",
          password_repeat: "password1234",
        },
      }),
      {},
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Registration service returned no token",
      code: "upstream",
    });
    expect(sessionCookiesWritten()).toEqual([]);
  });

  it("refuses an impersonation answered with no token and keeps the admin session", async () => {
    setTestSession({ token: adminToken, userId: "admin-id" });
    server.use(http.post(`${userAuthUrl}/sulogin`, () => new HttpResponse("")));

    const response = await startSu(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3019/api/auth/su-login",
        body: { targetUser: "target", password: "password" },
      }),
      {},
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Impersonation returned no token",
      code: "unauthenticated",
    });
    expect(sessionCookiesWritten()).toEqual([]);
    expect(cookie("bvbrc_token")).toBe(adminToken);
  });
});
