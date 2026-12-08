import { getAppBaseUrl, getRequiredEnv } from "@/lib/env";
import type {
  AuthErrorCode,
  Result,
  SigninCredentials,
  SignupCredentials,
  UpstreamProfilePatch,
  UserProfile,
} from "@/lib/auth/types";
import {
  describeUpstreamResponse,
  fetchUpstream,
  hostOf,
  upstreamCauseCode,
  UpstreamError,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { bvbrcServerUserAgent } from "@/lib/api/server-user-agent";
import { fail, networkFailure, ok } from "../result";

function joinUrl(base: string, path = ""): string {
  return path
    ? `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`
    : base;
}

/**
 * Never logs the URL path, headers, body or error text, which carry usernames,
 * credentials and tokens.
 */
function logUpstreamFailure(
  service: string,
  input: string,
  init: RequestInit,
  outcome: string,
  startedAt: number,
): void {
  const host = hostOf(input) ?? "unknown host";
  const method = (init.method ?? "GET").toUpperCase();
  console.error(
    `[auth] ${service} (${host}) ${method} failed: ${outcome} after ${String(Date.now() - startedAt)} ms`,
  );
}

/** The `name` of the error a failure came from, looking through `fetchUpstream`'s `UpstreamError`. */
function causeName(cause: unknown): string | undefined {
  const inner = cause instanceof UpstreamError ? cause.cause : cause;
  if (typeof inner !== "object" || inner === null || !("name" in inner)) {
    return undefined;
  }
  return typeof inner.name === "string" ? inner.name : undefined;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A spent budget (headers or body) logs as a timeout; everything else by its socket code or error name. */
function failureOutcome(cause: unknown, timeoutMs: number): string {
  const name = causeName(cause);
  if (name === "TimeoutError") {
    return `timed out (budget ${String(timeoutMs)} ms)`;
  }
  return upstreamCauseCode(cause) ?? name ?? "network error";
}

/**
 * `new Headers` rejects a value HTTP cannot carry, and its message quotes the
 * value, which for `Authorization` is a session token. The reason stays; the
 * quoted value does not, so it reaches no log, response or banner.
 */
function requestHeaders(init: RequestInit): Headers {
  try {
    const headers = new Headers(init.headers);
    headers.set("User-Agent", bvbrcServerUserAgent);
    return headers;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "invalid header";
    throw new TypeError(reason.replace(/"[\s\S]*"/, '"…"'));
  }
}

/**
 * `service` is the lower-case phrase failure messages name, so a timeout reads
 * "The BV-BRC authentication service did not respond." rather than a fallback
 * sentence with a suffix glued on. `fetchUpstream` owns the budget and its e2e
 * cap, so a spent budget names no number: under the e2e cap it would be a lie.
 */
async function request(
  input: string,
  init: RequestInit,
  service: string,
  timeoutMs: number = upstreamTimeoutMs.identity,
): Promise<Result<Response>> {
  const startedAt = Date.now();
  try {
    // Inside the try: a session token comes from a cookie, and a newline or
    // non-Latin-1 character in it makes the headers throw. That must read as a
    // failed lookup, not escape to a caller with no catch (the root layout).
    const response = await fetchUpstream(
      input,
      { ...init, headers: requestHeaders(init) },
      { service, timeoutMs },
    );
    // The budget also bounds the body: a stalled body rejects here with the
    // budget's TimeoutError, outside fetchUpstream's mapping, so the catch maps
    // it. Keep the buffering: callers read the body without a catch.
    const body = response.body ? await response.arrayBuffer() : null;
    // A 4xx is the caller's (wrong password, taken username), not an outage;
    // logging it adds noise.
    if (response.status >= 500) {
      logUpstreamFailure(
        service,
        input,
        init,
        `HTTP ${String(response.status)}`,
        startedAt,
      );
    }
    return ok(
      new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      }),
    );
  } catch (cause) {
    logUpstreamFailure(
      service,
      input,
      init,
      failureOutcome(cause, timeoutMs),
      startedAt,
    );
    // A spent budget, in the header phase (an UpstreamError wrapping the
    // TimeoutError) or the body phase (the raw TimeoutError), reads the same
    // and names no budget. Any other failure keeps its own wording.
    if (causeName(cause) === "TimeoutError") {
      return fail(
        "service_unavailable",
        `${capitalize(service)} did not respond.`,
        504,
      );
    }
    return { data: null, error: networkFailure(cause, service) };
  }
}

function codeForStatus(status: number): AuthErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "service_unavailable";
  if (status >= 400) return "validation";
  return "unknown";
}

/**
 * A 4xx keeps the operation's own wording; a 5xx says the service is
 * unavailable, so an outage never reads as a wrong password.
 */
async function httpFailure<T>(
  response: Response,
  fallback: string,
  service: string,
  authFailureCode?: "unauthorized" | "invalid_credentials",
): Promise<Result<T>> {
  const code =
    authFailureCode && (response.status === 401 || response.status === 403)
      ? authFailureCode
      : codeForStatus(response.status);
  if (response.status < 500) return fail(code, fallback, response.status);
  const body = await response.text().catch(() => "");
  return fail(
    code,
    describeUpstreamResponse(response, body, service).message,
    response.status,
  );
}

const authenticationService = "the BV-BRC authentication service";
const registrationService = "the BV-BRC registration service";
const profileService = "the BV-BRC profile service";
const passwordResetService = "the BV-BRC password reset service";
const verificationService = "the BV-BRC verification service";
const emailVerificationService = "the BV-BRC email verification service";
const passwordService = "the BV-BRC password service";

function isUserProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Record<string, unknown>;
  return (
    typeof profile.id === "string" &&
    profile.id.length > 0 &&
    typeof profile.email === "string" &&
    typeof profile.email_verified === "boolean" &&
    typeof profile.first_name === "string" &&
    typeof profile.last_name === "string" &&
    typeof profile.l_id === "string" &&
    typeof profile.creation_date === "string" &&
    typeof profile.last_login === "string" &&
    typeof profile.organisms === "string" &&
    typeof profile.reverification === "boolean" &&
    typeof profile.source === "string"
  );
}

async function readToken(
  response: Response,
  fallback: string,
): Promise<Result<{ token: string }>> {
  const headerToken = response.headers.get("Authorization")?.trim();
  const token = headerToken || (await response.text()).trim();
  return token ? ok({ token }) : fail("service_unavailable", fallback, 502);
}

export async function authenticate(
  credentials: SigninCredentials,
): Promise<Result<{ token: string }>> {
  const result = await request(
    getRequiredEnv("USER_AUTH_URL"),
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        username: credentials.username,
        password: credentials.password,
      }),
    },
    authenticationService,
  );
  if (result.error) return result;
  if (!result.data.ok) {
    return httpFailure(
      result.data,
      "Authentication failed",
      authenticationService,
      "invalid_credentials",
    );
  }
  return readToken(result.data, "Authentication service returned no token");
}

export async function registerUser(
  input: SignupCredentials,
): Promise<Result<{ token: string }>> {
  // The user service records the site an account was created from only if the
  // caller declares it, so the value comes from server config, never the
  // request.
  const siteUrl = getAppBaseUrl();
  const result = await request(
    getRequiredEnv("USER_REGISTER_URL"),
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        first_name: input.first_name || "",
        middle_name: input.middle_name || "",
        last_name: input.last_name || "",
        username: input.username,
        email: input.email,
        affiliation: input.affiliation || "",
        organisms: input.organisms || "",
        interests: input.interests || "",
        password: input.password,
        password_repeat: input.password_repeat,
        registration_site_url: siteUrl,
      }),
    },
    registrationService,
  );
  if (result.error) return result;
  if (!result.data.ok) {
    return httpFailure(result.data, "Registration failed", registrationService);
  }
  return readToken(result.data, "Registration service returned no token");
}

export async function impersonateUser(
  actingUserId: string,
  targetUser: string,
  password: string,
): Promise<Result<{ token: string }>> {
  const result = await request(
    joinUrl(getRequiredEnv("USER_AUTH_URL"), "sulogin"),
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        targetUser,
        password,
        username: actingUserId,
      }),
    },
    authenticationService,
  );
  if (result.error) return result;
  if (!result.data.ok) {
    return httpFailure(
      result.data,
      "Impersonation failed",
      authenticationService,
      "invalid_credentials",
    );
  }
  const token = (await result.data.text()).trim();
  return token
    ? ok({ token })
    : fail("invalid_credentials", "Impersonation returned no token", 401);
}

export async function getProfile(
  userId: string,
  token: string,
  options?: { timeoutMs?: number },
): Promise<Result<UserProfile>> {
  const result = await request(
    joinUrl(getRequiredEnv("USER_URL"), encodeURIComponent(userId)),
    { headers: { Accept: "application/json", Authorization: token } },
    profileService,
    options?.timeoutMs,
  );
  if (result.error) return result;
  if (!result.data.ok) {
    return httpFailure(
      result.data,
      "Profile lookup failed",
      profileService,
      "unauthorized",
    );
  }
  const rawProfile: unknown = await result.data.json().catch(() => null);
  const profile =
    rawProfile && typeof rawProfile === "object"
      ? {
          ...rawProfile,
          creation_date:
            (rawProfile as Record<string, unknown>).creation_date ??
            (rawProfile as Record<string, unknown>).creationDate,
          last_login:
            (rawProfile as Record<string, unknown>).last_login ??
            (rawProfile as Record<string, unknown>).lastLogin,
        }
      : rawProfile;
  return isUserProfile(profile)
    ? ok(profile)
    : fail(
        "service_unavailable",
        "Profile service returned an invalid response",
        502,
      );
}

export async function updateProfile(
  userId: string,
  token: string,
  patches: UpstreamProfilePatch[],
): Promise<Result<void>> {
  const result = await request(
    joinUrl(getRequiredEnv("USER_URL"), encodeURIComponent(userId)),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json-patch+json",
        Accept: "application/json",
        Authorization: token,
      },
      body: JSON.stringify(patches),
    },
    profileService,
  );
  if (result.error) return result;
  return result.data.ok
    ? ok(undefined)
    : httpFailure(
        result.data,
        "Failed to update profile",
        profileService,
        "unauthorized",
      );
}

export async function requestPasswordReset(
  usernameOrEmail: string,
): Promise<Result<void>> {
  const result = await request(
    getRequiredEnv("USER_PASSWORD_RESET_URL"),
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: usernameOrEmail }),
    },
    passwordResetService,
  );
  if (result.error) return result;
  return result.data.ok
    ? ok(undefined)
    : httpFailure(
        result.data,
        "Failed to send password reset email",
        passwordResetService,
      );
}

export async function sendVerificationEmail(
  userId: string,
  token: string,
): Promise<Result<void>> {
  const result = await request(
    getRequiredEnv("USER_VERIFICATION_URL"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: token,
      },
      body: JSON.stringify({ id: userId }),
    },
    verificationService,
  );
  if (result.error) return result;
  return result.data.ok
    ? ok(undefined)
    : httpFailure(
        result.data,
        "Failed to send verification email",
        verificationService,
        "unauthorized",
      );
}

export async function verifyEmailToken(
  verificationToken: string,
  username: string,
): Promise<Result<void>> {
  const result = await request(
    getRequiredEnv("USER_VERIFICATION_URL"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ token: verificationToken, username }),
    },
    emailVerificationService,
  );
  if (result.error) return result;
  if (result.data.ok) return ok(undefined);
  if (result.data.status >= 500 || result.data.status === 429) {
    return httpFailure(
      result.data,
      "Email verification failed",
      emailVerificationService,
    );
  }
  return fail("validation", "Email verification failed", result.data.status);
}

export async function changePassword(
  userId: string,
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<Result<void>> {
  const result = await request(
    joinUrl(getRequiredEnv("USER_URL"), "/"),
    {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        id: 1,
        jsonrpc: "2.0",
        method: "setPassword",
        params: [userId, currentPassword, newPassword],
      }),
    },
    passwordService,
  );
  if (result.error) return result;
  if (!result.data.ok) {
    return httpFailure(
      result.data,
      "Failed to change password",
      passwordService,
      "unauthorized",
    );
  }
  const body = (await result.data.json().catch(() => null)) as {
    error?: { message?: unknown };
  } | null;
  if (body?.error) {
    return fail("validation", "Failed to change password", 400);
  }
  return ok(undefined);
}

export function extractRealmFromToken(token: string): string | undefined {
  const unMatch = token.match(/(?:^|\|)un=([^|]+)/);
  if (!unMatch) return undefined;
  const atIndex = unMatch[1].indexOf("@");
  return atIndex === -1 ? undefined : unMatch[1].slice(atIndex + 1);
}
