/**
 * The workspace path of a `ws://` location, else `null`; a `.` or `..` segment is `null` too, so a location cannot walk out of its folder.
 * GoWe's `ws:///user@realm/…` and the two-slash form are the same path, returned with one leading slash and not URL-decoded.
 */
export function wsLocationToPath(location: unknown): string | null {
  if (typeof location !== "string") return null;
  if (location.slice(0, 5).toLowerCase() !== "ws://") return null;
  const rest = location.slice(5).replace(/^\/+/, "");
  if (rest === "") return null;
  if (rest.split("/").some((segment) => segment === "." || segment === "..")) {
    return null;
  }
  return `/${rest}`;
}
