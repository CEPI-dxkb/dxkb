/**
 * Realm of a bare workspace user name. The client reads this constant because `DEFAULT_REALM` is
 * not browser-visible; it changes to `dxkb` when the migration completes.
 */
export const defaultRealm = "bvbrc";

/**
 * Default workspace realm, read at call time so tests can override via
 * `process.env`; falls back to `defaultRealm` until the migration to `dxkb` completes.
 */
export function getDefaultRealm(): string {
  return process.env.DEFAULT_REALM ?? defaultRealm;
}
