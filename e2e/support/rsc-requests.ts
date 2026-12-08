import { expect, type Locator, type Page, type Request } from "@playwright/test";

/**
 * Tracks Next's RSC requests (`_rsc=`): the prefetches of in-viewport links
 * and the payloads a history step re-fetches. A hard navigation cancels the
 * in-flight ones, which WebKit reports as unhandled TypeErrors, and WebKit
 * cancels a history step taken while one is pending ("Navigation canceled by
 * policy check"). `networkidle` does not close the gap: it waits on the
 * document's connections only, and after a same-document step it returns at
 * once. Call before the first navigation.
 */
export function trackRscRequests(page: Page) {
  const inFlight = new Set<Request>();
  const settledPaths = new Set<string>();
  // A prefetch counts for the document that made it. Between a document
  // request and its commit the old document still runs, and the requests it
  // starts then may never report an end, so the new document begins at the
  // commit, not at the request. A same-document history step commits too
  // (`framenavigated`) but sends no document request, so it keeps the set.
  const documentOf = new Map<Request, number>();
  let currentDocument = 0;
  let documentRequested = false;

  const isRsc = (request: Request) =>
    new URL(request.url()).searchParams.has("_rsc");
  const settle = (request: Request) => {
    if (!isRsc(request)) return;
    inFlight.delete(request);
    if (documentOf.get(request) === currentDocument) {
      settledPaths.add(new URL(request.url()).pathname);
    }
    documentOf.delete(request);
  };
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documentRequested = true;
      return;
    }
    if (!isRsc(request)) return;
    inFlight.add(request);
    documentOf.set(request, currentDocument);
  });
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame() || !documentRequested) return;
    documentRequested = false;
    currentDocument += 1;
    inFlight.clear();
    settledPaths.clear();
  });
  page.on("requestfinished", settle);
  page.on("requestfailed", settle);

  return {
    /**
     * Waits until no RSC request is in flight and every in-viewport link in
     * `links` has had its prefetch since the last document load. It only
     * sees requests that have already started: after a same-document history
     * step every link path is already recorded as settled, so it does not
     * wait for a re-fetch that has not been sent yet. A caller taking such a
     * step waits for a request to the step's URL first.
     */
    awaitPrefetchesSettled: async (links: Locator): Promise<void> => {
      await expect
        .poll(
          async () => {
            if (inFlight.size > 0) return false;
            const paths = await links.evaluateAll((anchors) =>
              anchors
                .filter((anchor) => {
                  const { top, bottom } = anchor.getBoundingClientRect();
                  return bottom > 0 && top < window.innerHeight;
                })
                .map(
                  (anchor) =>
                    new URL((anchor as HTMLAnchorElement).href).pathname,
                ),
            );
            return (
              paths.length > 0 && paths.every((path) => settledPaths.has(path))
            );
          },
          {
            message: `prefetches for ${String(links)} did not settle`,
            timeout: 15_000,
          },
        )
        .toBe(true);
    },
  };
}
