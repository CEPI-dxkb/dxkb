import { http, HttpResponse, type HttpHandler } from "msw";
import { NextRequest } from "next/server";

import { GET } from "@/app/api/rcsb/entry-ids/route";
import { rcsbEntryIdsRoute } from "@/lib/rcsb/entry-ids";
import { rcsbEntryIdsUrl } from "@/lib/rcsb/entry-ids-server";

/**
 * RCSB's list answers with `upstream` (IDs, or a fresh failure per read) and `/api/rcsb/entry-ids` runs the real route over it.
 * `routeReads` collects each route request's query string.
 */
export function rcsbEntryIdHandlers(
  upstream: readonly string[] | (() => Response),
  routeReads?: string[],
): HttpHandler[] {
  return [
    http.get(rcsbEntryIdsUrl, () =>
      typeof upstream === "function" ? upstream() : HttpResponse.json([...upstream]),
    ),
    http.get(`*${rcsbEntryIdsRoute}`, ({ request }) => {
      routeReads?.push(new URL(request.url).search);
      return GET(new NextRequest(request), {});
    }),
  ];
}
