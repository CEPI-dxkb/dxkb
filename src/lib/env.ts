export function getRequiredEnv(key: string): string {
  const value = process.env[key];
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

/**
 * An env var's trimmed value, or `undefined` when unset or blank. Read through
 * `key` on purpose: Next inlines a literal `NEXT_PUBLIC_*` member read with its
 * `next build` value in server bundles too, ignoring the environment the
 * server starts with (the e2e loopback, a host's own).
 */
export function getOptionalEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
}

/** True only for the Playwright harness, which sets `E2E_MOCK_ENABLED=1`; read at call time. */
export function isE2eMockEnabled(): boolean {
  return process.env.E2E_MOCK_ENABLED === "1";
}

/** The deployment's public origin from `APP_BASE_URL`, which BV-BRC services match exactly; required so one tier cannot pass as another, and normalized to a bare origin. */
export function getAppBaseUrl(): string {
  const configured = getRequiredEnv("APP_BASE_URL");
  let url: URL | null = null;
  try {
    url = new URL(configured);
  } catch {
    // invalid URL: rejected below
  }
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new Error(
      `APP_BASE_URL must be an absolute http(s) URL, got "${configured}"`,
    );
  }
  return url.origin;
}
