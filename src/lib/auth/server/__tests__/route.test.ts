import { NextResponse } from "next/server";
import {
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { requireAuthSession, withAuth } from "../route";

// The session is read from the shared test cookie store (`setTestSession`);
// `vitest.setup.ts` empties it after every test.
describe("direct route helpers", () => {
  it("returns session_expired only when an app guard has no session", async () => {
    const handler = vi.fn();
    const response = await withAuth(handler)(mockNextRequest(), {});
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Authentication required",
      code: "session_expired",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("passes the session from the cookies to a handler with its route context", async () => {
    setTestSession({ token: "alice-token", userId: "alice", realm: "bvbrc" });
    const response = await withAuth<{ params: string }>((_request, context) =>
      Promise.resolve(NextResponse.json(context)),
    )(mockNextRequest(), { params: "p" });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      params: "p",
      token: "alice-token",
      userId: "alice",
      realm: "bvbrc",
    });
  });

  it("rejects a required session read without a session and returns the cookie session", async () => {
    await expect(requireAuthSession()).rejects.toThrow(
      "Authentication required",
    );

    setTestSession({ token: "alice-token", userId: "alice" });
    await expect(requireAuthSession()).resolves.toEqual({
      token: "alice-token",
      userId: "alice",
    });
  });
});
