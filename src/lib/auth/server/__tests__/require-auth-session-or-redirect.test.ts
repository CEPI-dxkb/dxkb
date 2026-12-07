import { setTestSession } from "@/test-helpers/api-route-helpers";
import { requireAuthSessionOrRedirect } from "../route";

// `redirect` is the global `next/navigation` mock from `vitest.setup.ts`, which
// throws `NEXT_REDIRECT: <url>` as Next's does.
describe("requireAuthSessionOrRedirect", () => {
  it("returns the session read from the cookies", async () => {
    setTestSession({ token: "alice-token", userId: "alice", realm: "bvbrc" });

    await expect(
      requireAuthSessionOrRedirect("/workspace/home"),
    ).resolves.toEqual({ token: "alice-token", userId: "alice", realm: "bvbrc" });
  });

  it("sends a visitor without a session to sign-in, carrying the page whole", async () => {
    await expect(
      requireAuthSessionOrRedirect("/workspace/home/a&b=c#d"),
    ).rejects.toThrow(
      "NEXT_REDIRECT: /sign-in?redirect=/workspace/home/a%26b%3Dc%23d",
    );
  });
});
