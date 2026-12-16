import { encodeQueryComponent } from "@/lib/url";

export const protectedPageRequestHeader = "x-dxkb-request-path";

const protectedPagePrefixes = [
  "/copilot",
  "/workspace",
  "/jobs",
  "/settings",
  "/viewer",
] as const;

function isPathOrDescendant(path: string, route: string): boolean {
  return path === route || path.startsWith(`${route}/`);
}

/**
 * Service pages (`/services/<slug>`) are not listed: signed out, they render
 * the service's summary with the sign-in form embedded (`ServiceSignInGate`)
 * instead of redirecting to `/sign-in`.
 */
export function isProtectedPagePath(path: string): boolean {
  return protectedPagePrefixes.some((prefix) =>
    isPathOrDescendant(path, prefix),
  );
}

export function signInHref(destination: string): string {
  return `/sign-in?redirect=${encodeQueryComponent(destination)}`;
}
