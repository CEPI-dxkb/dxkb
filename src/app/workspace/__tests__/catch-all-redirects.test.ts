import {
  clearTestCookies,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import WorkspaceHomeRedirect from "../home/[[...path]]/page";
import WorkspaceSharedRedirect from "../shared/[[...path]]/page";

// The real `requireAuthSessionOrRedirect` reads the session cookies
// (`setTestSession`); `redirect` is the global `next/navigation` mock from
// `vitest.setup.ts`, which throws `NEXT_REDIRECT: <url>` as Next's does.

const userId = "e2e-test-user@patricbrc.org";

/**
 * A page receives catch-all segments percent-encoded, so re-encoding them
 * without reading them back double-encodes the target; feed segments the way
 * Next does.
 */
function pageParams(segments: string[]) {
  return {
    params: Promise.resolve({ path: segments.map(encodeURIComponent) }),
  };
}

async function redirectTargetOf(
  page: (props: { params: Promise<{ path?: string[] }> }) => Promise<unknown>,
  segments: string[],
): Promise<string> {
  try {
    await page(pageParams(segments));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return message.replace("NEXT_REDIRECT: ", "");
  }
  throw new Error("expected the page to redirect");
}

describe("workspace catch-all redirects", () => {
  beforeEach(() => {
    setTestSession({ token: "token", userId });
  });

  it.each([
    ["no segments", [], ""],
    ["a plain segment", ["reads"], "/reads"],
    ["a space", ["my folder"], "/my%20folder"],
    ["a slash inside one segment", ["a/b"], "/a%2Fb"],
    ["a literal percent", ["100%done"], "/100%25done"],
    ["the Genome Groups folder", ["Genome Groups"], "/Genome%20Groups"],
    ["the Feature Groups folder", ["Feature Groups"], "/Feature%20Groups"],
  ])(
    "home: encodes %s exactly once in the redirect target",
    async (_name, segments, expectedSuffix) => {
      await expect(
        redirectTargetOf(WorkspaceHomeRedirect, segments),
      ).resolves.toBe(
        `/workspace/e2e-test-user@patricbrc.org/home${expectedSuffix}`,
      );
    },
  );

  it.each([
    ["a space", ["my folder"], "/my%20folder"],
    ["a literal percent", ["100%done"], "/100%25done"],
  ])(
    "shared: encodes %s exactly once in the redirect target",
    async (_name, segments, expectedSuffix) => {
      await expect(
        redirectTargetOf(WorkspaceSharedRedirect, segments),
      ).resolves.toBe(
        `/workspace/e2e-test-user@patricbrc.org${expectedSuffix}`,
      );
    },
  );

  it("qualifies a bare session user id with the session realm", async () => {
    // The profile service returns `id` without a realm; legacy PATRIC accounts
    // live under `@patricbrc.org`, not `@bvbrc`.
    setTestSession({
      token: "token",
      userId: "clark.cucinell",
      realm: "patricbrc.org",
    });

    await expect(redirectTargetOf(WorkspaceHomeRedirect, [])).resolves.toBe(
      "/workspace/clark.cucinell@patricbrc.org/home",
    );
    await expect(redirectTargetOf(WorkspaceSharedRedirect, [])).resolves.toBe(
      "/workspace/clark.cucinell@patricbrc.org",
    );
  });

  it("passes the singly encoded path to the auth redirect target too", async () => {
    // A signed-out visitor is sent to sign-in with the return path, so it has
    // the same double-encoding exposure.
    clearTestCookies();

    const target = await redirectTargetOf(WorkspaceHomeRedirect, ["my folder"]);

    const signIn = new URL(target, "http://localhost");
    expect(signIn.pathname).toBe("/sign-in");
    expect(signIn.searchParams.get("redirect")).toBe(
      "/workspace/home/my%20folder",
    );
  });
});
