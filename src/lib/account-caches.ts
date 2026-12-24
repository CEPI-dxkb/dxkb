/** Clears module-level account caches (outside TanStack Query) on account change; modules register on load so auth paths do not import each cache. */
export interface AccountCacheClearOptions {
  /** The session is still the old account's until sign-out ends it, so a clear must not read anything again. */
  signingOut?: boolean;
}

const accountCacheClears = new Set<(options: AccountCacheClearOptions) => void>();

export function registerAccountCacheClear(
  clear: (options: AccountCacheClearOptions) => void,
): void {
  accountCacheClears.add(clear);
}

export function clearAccountCaches(options: AccountCacheClearOptions = {}): void {
  for (const clear of accountCacheClears) clear(options);
}
