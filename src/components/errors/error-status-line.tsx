import { DataRepositoryError } from "@/lib/data-api/client";

/** The status the BV-BRC data service answered, which the route may have replaced, and the id to quote to support. */
export function errorStatusText(error: unknown): string | undefined {
  if (!(error instanceof DataRepositoryError)) return undefined;
  const parts = [
    `HTTP ${String(error.upstreamStatus ?? error.status)}`,
    error.reference ? `Reference ${error.reference}` : undefined,
  ];
  return parts.filter(Boolean).join(" · ");
}

export function ErrorStatusLine({ error }: { error: unknown }) {
  const text = errorStatusText(error);
  return text ? <p className="mt-1 text-xs">{text}</p> : null;
}
