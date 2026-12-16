import "server-only";

import type { ServerDataRepository } from "./repository";
import {
  resolveServerDataRepository,
  type DataApiReadScope,
} from "./server-policy";

/**
 * `readScope` is required so a collection-backed caller cannot silently inherit
 * the member cache.
 * A missing base URL throws a `not_configured` `DataApiError` whose message names the env var,
 * because Next redacts it in production; `anonymous`, `bypassDataCache` and the lack of
 * React `cache()` are explained in `server-policy.ts`.
 */
export async function createServerDataRepository(options: {
  readScope: DataApiReadScope;
  anonymous?: true;
  bypassDataCache?: true;
  fetch?: typeof fetch;
}): Promise<ServerDataRepository> {
  const { repository } = await resolveServerDataRepository({
    readScope: options.readScope,
    notConfigured: { message: "NEXT_PUBLIC_DATA_API is not configured." },
    anonymous: options.anonymous,
    bypassDataCache: options.bypassDataCache,
    fetch: options.fetch,
  });
  return repository;
}
