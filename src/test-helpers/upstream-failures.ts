import { delay, HttpResponse } from "msw";

/** Upstream failures for MSW handlers: undici rejects with `TypeError("fetch failed")` and the socket error in `cause`, which a handler can reproduce by throwing `connectTimeout()`. */
export function undiciFetchFailure(code: string, causeMessage: string): TypeError {
  const cause = Object.assign(new Error(causeMessage), { code });
  return Object.assign(new TypeError("fetch failed", { cause }), {
    code: undefined,
    errno: undefined,
  });
}

export function connectTimeout(): TypeError {
  return undiciFetchFailure(
    "UND_ERR_CONNECT_TIMEOUT",
    "Connect Timeout Error (attempted address: p3.theseed.org:443, timeout: 10000ms)",
  );
}

export function connectionRefused(): TypeError {
  return undiciFetchFailure("ECONNREFUSED", "connect ECONNREFUSED 127.0.0.1:443");
}

export const maintenancePageHtml = `<!doctype html>
<title>Site Maintenance</title>
<style>
  body { text-align: center; padding: 150px; }
  h1 { font-size: 50px; }
  body { font: 20px Helvetica, sans-serif; color: #333; }
  article { display: block; text-align: left; width: 650px; margin: 0 auto; }
</style>
<article>
    <h1>We&rsquo;ll be back soon!</h1>
    <div>
        <p>Sorry for the inconvenience. Service will be back soon.</p>
    </div>
</article>`;

export const maintenanceSummary = "Site Maintenance — We’ll be back soon!";

export function maintenancePage(status = 503): HttpResponse<string> {
  return new HttpResponse(maintenancePageHtml, {
    status,
    statusText: status === 503 ? "Service Unavailable" : "Internal Server Error",
    headers: { "Content-Type": "text/html" },
  });
}

export async function neverRespond(): Promise<never> {
  await delay("infinite");
  throw new Error("unreachable");
}

const realTimeout = AbortSignal.timeout.bind(AbortSignal);

/** Fires every `AbortSignal.timeout` budget after `ms` while messages still name the production budget; undo with `vi.restoreAllMocks()`. */
export function shortenTimeouts(ms = 20): void {
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(ms));
}

/**
 * Requests whose stalled body still waits for an abort. undici's `Request`
 * follows the caller's signal through a `WeakRef` to an `AbortController` only
 * the request itself holds, and once the handler returns nothing else holds the
 * request, so a garbage collection during the stall would cut the abort off and
 * hang the test (measured: a forced GC mid-stall hung 57% of runs).
 */
const stalledRequests = new Set<Request>();

/**
 * Headers arrive, then the body stalls until the client aborts. MSW does not
 * tie a request's abort to a mocked body, so a plain stalled stream would hang
 * the test forever; this one errors with the abort's reason the way undici's
 * body does, so a budget that must bound the body read actually fires. The
 * request stays pinned in `stalledRequests` until then, so the abort still
 * reaches it after a GC.
 */
export function stalledBodyUntilAborted({
  request,
}: {
  request: Request;
}): HttpResponse<ReadableStream> {
  return new HttpResponse(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("partial"));
        const { signal } = request;
        if (signal.aborted) {
          controller.error(signal.reason);
          return;
        }
        stalledRequests.add(request);
        signal.addEventListener(
          "abort",
          () => {
            stalledRequests.delete(request);
            controller.error(signal.reason);
          },
          { once: true },
        );
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}
