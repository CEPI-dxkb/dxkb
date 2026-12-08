import { ApiCallError, statusToErrorCode } from "./types";

let reloadScheduled = false;

async function credentialedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  return fetch(input, { ...init, credentials: "include" });
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (response.ok) {
    const text = await response.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as T;
    }
  }
  return throwResponseError(response);
}

/**
 * A failed response as an `ApiCallError` carrying the route's own message, reloading once on an expired session.
 * Exported for a caller that must read a response's stream itself (`loadBlastResult`) and so cannot use `apiGet`.
 */
export async function throwResponseError(response: Response): Promise<never> {
  const parsed: unknown = await response.json().catch(() => null);
  // `null`, a number or a string is valid JSON with no fields to read.
  const body = (
    typeof parsed === "object" && parsed !== null ? parsed : {}
  ) as {
    error?: unknown;
    message?: unknown;
    details?: unknown;
    code?: unknown;
  };
  if (
    body.code === "session_expired" &&
    !reloadScheduled &&
    typeof window !== "undefined"
  ) {
    reloadScheduled = true;
    window.location.reload();
  }
  const message =
    typeof body.error === "string"
      ? body.error
      : typeof body.message === "string"
        ? body.message
        : `HTTP ${String(response.status)} ${response.statusText}`.trim();

  throw new ApiCallError({
    message,
    status: response.status,
    code:
      body.code === "session_expired"
        ? "session_expired"
        : statusToErrorCode(response.status),
    details: body.details,
  });
}

export async function apiCall<T>(
  url: string,
  body: unknown,
  init?: Omit<RequestInit, "method" | "body" | "credentials">,
): Promise<T> {
  const response = await credentialedFetch(url, {
    ...init,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers instanceof Headers || Array.isArray(init?.headers)
        ? {}
        : init?.headers),
    },
    body: JSON.stringify(body),
  });
  return handleResponse<T>(response);
}

/**
 * A GET whose successful body is returned as the exact text the route sent (`""` when empty), never parsed as JSON,
 * for text such as a job log. Failures are handled as `apiGet` handles them.
 */
export async function apiGetText(
  url: string,
  init?: Omit<RequestInit, "method" | "body" | "credentials">,
): Promise<string> {
  const response = await credentialedFetch(url, { ...init, method: "GET" });
  if (response.ok) return response.text();
  return throwResponseError(response);
}

export async function apiGet<T>(
  url: string,
  params?: Record<string, string | number | boolean | undefined>,
  init?: Omit<RequestInit, "method" | "body" | "credentials">,
): Promise<T> {
  let fullUrl = url;
  if (params) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        searchParams.set(key, String(value));
      }
    }
    const qs = searchParams.toString();
    if (qs) fullUrl = `${url}?${qs}`;
  }

  const response = await credentialedFetch(fullUrl, { ...init, method: "GET" });
  return handleResponse<T>(response);
}
