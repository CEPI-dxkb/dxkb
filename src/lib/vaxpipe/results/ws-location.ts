/**
 * The workspace path of a `ws://` location, or `null` for anything else.
 *
 * GoWe delivers `ws:///user@realm/home/…` (three slashes); the two-slash form
 * `ws://user@realm/…` means the same path. Both come out with a single leading
 * slash. `file://`, `http(s)://`, an empty path and non-strings are `null`:
 * only a `ws://` file can be read through the workspace. A path with a `.` or
 * `..` segment is `null` too, so a location cannot walk out of the folder it
 * names. The path is not URL-decoded.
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
