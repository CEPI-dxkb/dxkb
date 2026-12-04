import { http, HttpResponse } from "msw";

import { server } from "./msw-server";
import {
  connectTimeout,
  maintenancePage,
  neverRespond,
  shortenTimeouts,
} from "./upstream-failures";

interface GoweFailureCases {
  /** The verb the route calls GoWe with. */
  method: "get" | "put";
  /** Every GoWe URL the route calls, without its query string: each one answers with the failure under test. */
  urls: string[];
  /** Calls the route with a valid request and a signed-in session. */
  invoke: () => Promise<Response>;
}

async function reply(response: Response): Promise<{ error: string; code: string }> {
  return (await response.json()) as { error: string; code: string };
}

/**
 * The failures every Vaxpipe route answers the same way (`upstreamFailureResponse`
 * over `goweCall`). The calling file sets `GOWE_API_URL`, a session and a
 * silenced `console.error`, and restores mocks and stubbed env after each test
 * (`shortenTimeouts` and the missing-URL case rely on that).
 */
export function describeGoweFailures({ method, urls, invoke }: GoweFailureCases): void {
  const answerAll = (resolver: () => Response | Promise<Response>) => {
    server.use(...urls.map((url) => http[method](url, resolver)));
  };

  describe("when GoWe fails", () => {
    it.each([
      [401, "token rejected"],
      [403, "not your run"],
      [404, "no such submission"],
      [409, "submission is not running"],
    ])("keeps the status and message of a %i answer", async (status, message) => {
      answerAll(() =>
        HttpResponse.json({ error: { code: "refused", message } }, { status }),
      );

      const response = await invoke();

      expect(response.status).toBe(status);
      expect((await reply(response)).error).toContain(message);
    });

    it("answers 502 for a 200 that is not JSON", async () => {
      answerAll(
        () =>
          new HttpResponse("<html>gateway</html>", {
            status: 200,
            headers: { "Content-Type": "text/html" },
          }),
      );

      const response = await invoke();

      expect(response.status).toBe(502);
      const text = await response.text();
      expect(text).toContain("The GoWe workflow service");
      expect(text).not.toContain("<html>");
    });

    it("answers 502 for a 200 without a data field", async () => {
      answerAll(() => HttpResponse.json({ status: "ok" }));

      const response = await invoke();

      expect(response.status).toBe(502);
      expect((await reply(response)).error).toContain("without a `data` field");
    });

    it("answers a connect timeout with 504 and its cause", async () => {
      answerAll(() => {
        throw connectTimeout();
      });

      const response = await invoke();

      expect(response.status).toBe(504);
      await expect(response.json()).resolves.toEqual({
        error:
          "The GoWe workflow service did not respond (connection timed out after 10 s).",
        code: "upstream",
      });
    });

    it("gives up after the production budget and names it", async () => {
      shortenTimeouts();
      answerAll(neverRespond);

      const response = await invoke();

      expect(response.status).toBe(504);
      await expect(response.json()).resolves.toEqual({
        error: "The GoWe workflow service did not respond (timed out after 30 s).",
        code: "upstream",
      });
    });

    it("answers a maintenance page with 503 and never forwards its markup", async () => {
      answerAll(() => maintenancePage());

      const response = await invoke();

      expect(response.status).toBe(503);
      const text = await response.text();
      expect(text).not.toContain("<");
      expect((JSON.parse(text) as { error: string }).error).toContain(
        "The GoWe workflow service is unavailable",
      );
    });

    it("answers 503 naming GOWE_API_URL, not its value, when it is not set", async () => {
      vi.stubEnv("GOWE_API_URL", "");

      const response = await invoke();

      expect(response.status).toBe(503);
      const text = await response.text();
      expect(text).toContain("GOWE_API_URL");
      expect(text).not.toContain("gowe.test");
    });
  });
}
