import { testCookieOptions } from "@/test-helpers/api-route-helpers";

const sessionCookies = ["bvbrc_token", "bvbrc_user_id", "bvbrc_realm"];

/**
 * `session.ts` reads `NODE_ENV` and `AUTH_COOKIE_SECURE` once, when it loads,
 * so each case loads it afresh under its own environment. The cookies land in
 * the shared `testCookieStore` that `vitest.setup.ts` gives `next/headers`.
 */
async function writeSessionUnder(env: {
  NODE_ENV: string;
  AUTH_COOKIE_SECURE?: string;
}): Promise<void> {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", env.NODE_ENV);
  vi.stubEnv("AUTH_COOKIE_SECURE", env.AUTH_COOKIE_SECURE);
  const { writeSession } = await import("../session");
  await writeSession({ token: "token", userId: "alice", realm: "bvbrc" });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

// e2e covers AUTH_COOKIE_SECURE=false under `next start`
// (auth-lifecycle.spec.ts); these are the cases it cannot reach.
describe("session cookie Secure attribute", () => {
  it("is Secure in production when AUTH_COOKIE_SECURE is unset", async () => {
    await writeSessionUnder({ NODE_ENV: "production" });

    for (const name of sessionCookies) {
      expect(testCookieOptions(name)).toMatchObject({ secure: true });
    }
  });

  it("is Secure outside production when AUTH_COOKIE_SECURE=true", async () => {
    await writeSessionUnder({
      NODE_ENV: "development",
      AUTH_COOKIE_SECURE: "true",
    });

    for (const name of sessionCookies) {
      expect(testCookieOptions(name)).toMatchObject({ secure: true });
    }
  });
});
