import { toQueryString } from "@/lib/url";

/**
 * A route's `{error, code}` body is used verbatim so a specific diagnosis is
 * never replaced by a generic one; the status line is the fallback.
 */
async function failureDetail(response: Response): Promise<string> {
  const payload: unknown = await response.json().catch(() => null);
  const error =
    payload && typeof payload === "object"
      ? (payload as { error?: unknown }).error
      : undefined;
  return typeof error === "string" && error.trim() !== ""
    ? error
    : `${String(response.status)} ${response.statusText}`;
}

/**
 * Carries `status` so the app-wide retry policy skips an immediate retry of an
 * upstream outage (502-504).
 */
export async function httpFailure(
  response: Response,
  subject: string,
): Promise<Error> {
  return Object.assign(
    new Error(`${subject}: ${await failureDetail(response)}`),
    { status: response.status },
  );
}

export async function getOperationJson<T>(
  basePath: string,
  operation: string,
  query: Record<string, string>,
  subject: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(
    `${basePath}/${operation}?${toQueryString(new URLSearchParams(query))}`,
    { credentials: "include", signal },
  );
  if (!response.ok) throw await httpFailure(response, subject);
  return (await response.json()) as T;
}
