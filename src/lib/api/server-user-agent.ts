/**
 * User-Agent for server requests to BV-BRC hosts behind Cloudflare (bv-brc.org and its subdomains: services, account, Copilot, GoWe, Shock, Charon).
 * Cloudflare answers Node's default user agent with a managed 403 challenge ("Just a moment...") a server fetch cannot pass, and a browser user agent is challenged too because of TLS fingerprinting. This is a workaround for a Cloudflare rule DXKB does not own.
 */
export const bvbrcServerUserAgent = "curl/8.7.1 DXKB/1.0";

/** True for bv-brc.org and its subdomains, the hosts the Cloudflare rule covers. */
export function isBvbrcHost(input: string | URL): boolean {
  let hostname: string;
  try {
    hostname = (input instanceof URL ? input : new URL(input)).hostname;
  } catch {
    return false;
  }
  hostname = hostname.toLowerCase();
  return hostname === "bv-brc.org" || hostname.endsWith(".bv-brc.org");
}

/**
 * Server-side only: `headers` plus `User-Agent: bvbrcServerUserAgent` when `input` is a BV-BRC host and no User-Agent is set, in the same shape it came in; otherwise `headers` itself. Never use it for a browser request: a custom User-Agent forces a CORS preflight.
 */
export function withBvbrcServerUserAgent(
  input: string | URL,
  headers?: HeadersInit,
): HeadersInit | undefined {
  if (!isBvbrcHost(input) || new Headers(headers).has("User-Agent")) {
    return headers;
  }
  if (headers instanceof Headers) {
    const merged = new Headers(headers);
    merged.set("User-Agent", bvbrcServerUserAgent);
    return merged;
  }
  if (Array.isArray(headers)) {
    return [...headers, ["User-Agent", bvbrcServerUserAgent]];
  }
  return { ...headers, "User-Agent": bvbrcServerUserAgent };
}
