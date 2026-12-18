export { cn } from "cn";

export const noop: () => void = () => undefined;

/** Truncation cap for user-facing error messages; long payloads are condensed, never replaced. */
export const maxUserFacingErrorMessageLength = 300;

/** Turns a caught value into user-safe text: non-`Error` rejections and empty messages use `fallback`, and long messages are condensed. */
export function formatUserFacingErrorMessage(
  error: unknown,
  fallback: string,
): string {
  const message = error instanceof Error ? error.message.trim() : "";
  if (!message) return fallback;
  if (message.length <= maxUserFacingErrorMessageLength) return message;
  return `${message.slice(0, maxUserFacingErrorMessageLength).trimEnd()}…`;
}

/** A caught value as text for a log line or a composed message; text the user reads goes through `formatUserFacingErrorMessage`. */
export function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `formatUserFacingErrorMessage` behind a prefix naming the failed action; a message already starting with the prefix is not repeated. */
export function formatPrefixedErrorMessage(
  prefix: string,
  error: unknown,
): string {
  const reason = formatUserFacingErrorMessage(error, "");
  if (!reason) return `${prefix}.`;
  if (reason.toLowerCase().startsWith(prefix.toLowerCase())) return reason;
  return `${prefix}: ${reason}`;
}

/** Keeps both ends of a name longer than `maxLength`, so a file name's extension survives. */
export function truncateMiddle(text: string, maxLength = 36): string {
  if (text.length <= maxLength) return text;
  const edge = Math.floor(maxLength / 2) - 2;
  return `${text.slice(0, edge)}...${text.slice(text.length - edge)}`;
}

export function getFirstDefined(
  obj: Record<string, unknown>,
  ...keys: string[]
): unknown {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function property(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `crypto.randomUUID` exists only in a secure context, so a plain-HTTP origin gets a timestamped id. */
export function clientRowId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${String(Date.now())}-${Math.random().toString(16).slice(2)}`;
}

export function triggerDownload(url: string, filename?: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  if (filename) anchor.download = filename;
  else anchor.download = "";
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** The object URL is released on the next task because WebKit can still be resolving it when `click()` returns. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}
