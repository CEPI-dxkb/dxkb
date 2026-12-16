import { expect, type Locator, type Page, type Request } from "@playwright/test";

/**
 * Tracks RSC requests (`_rsc=`): WebKit reports ones a hard navigation cancels
 * as unhandled TypeErrors, and cancels a history step while one is pending
 * ("Navigation canceled by policy check"). `networkidle` watches only the document's connections and
 * returns at once after a same-document step; call before the first navigation.
 */
export function trackRscRequests(page: Page) {
  const inFlight = new Set<Request>();
  const settledPaths = new Set<string>();
  // A prefetch counts for the document that made it; a new document begins at
  // its commit, not its request, because the old one still runs between and its
  // requests may never report an end. A same-document history step commits
  // (`framenavigated`) with no document request, so it keeps the set.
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
     * `links` has had its prefetch since the last document load. After a
     * same-document history step every link path already counts as settled, so
     * a caller first waits for a request to the step's URL.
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
