import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { renderHook } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";

import {
  AuthBoundary,
  useExitImpersonation,
  useResendVerificationEmail,
} from "@/lib/auth/provider";
import { maintenanceSummary } from "@/test-helpers/upstream-failures";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper, testAuthUser } from "@/test-helpers/react";
import { valueImportsMatching } from "@/test-helpers/static-imports";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

function wrapper() {
  const QueryWrapper = createQueryClientWrapper();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryWrapper>
        <AuthBoundary user={testAuthUser}>{children}</AuthBoundary>
      </QueryWrapper>
    );
  };
}

describe("account action toasts", () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.success).mockClear();
  });

  it("does not statically import sonner from the root AuthBoundary provider", () => {
    const providerPath = resolve(__dirname, "../provider.tsx");
    const source = readFileSync(providerPath, "utf8");
    expect(
      valueImportsMatching(source, dirname(providerPath), /^sonner(?:\/|$)/),
    ).toEqual([]);
  });

  it("shows a success toast when resending the verification email succeeds", async () => {
    server.use(
      http.post("*/api/auth/send-verification-email", () =>
        HttpResponse.json({ ok: true }),
      ),
    );
    const { result } = renderHook(() => useResendVerificationEmail(), {
      wrapper: wrapper(),
    });

    await result.current();

    expect(toast.success).toHaveBeenCalledWith("Verification email sent");
  });

  it("shows a success toast when exiting impersonation succeeds", async () => {
    server.use(
      http.post("*/api/auth/su-exit", () =>
        HttpResponse.json({ user: testAuthUser }),
      ),
    );
    const { result } = renderHook(() => useExitImpersonation(), {
      wrapper: wrapper(),
    });

    await result.current();

    expect(toast.success).toHaveBeenCalledWith("Returned to your account");
  });

  it("keeps the server's reason when the verification email fails", async () => {
    const reason = `The BV-BRC verification service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`;
    server.use(
      http.post("*/api/auth/send-verification-email", () =>
        HttpResponse.json({ error: reason, code: "upstream" }, { status: 503 }),
      ),
    );
    const { result } = renderHook(() => useResendVerificationEmail(), {
      wrapper: wrapper(),
    });

    await result.current();

    expect(toast.error).toHaveBeenCalledWith(
      `Failed to send verification email: ${reason}`,
    );
  });

  it("keeps the browser's reason when the request never reaches the server", async () => {
    server.use(
      http.post("*/api/auth/send-verification-email", () =>
        HttpResponse.error(),
      ),
    );
    const { result } = renderHook(() => useResendVerificationEmail(), {
      wrapper: wrapper(),
    });

    await result.current();

    expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/^Failed to send verification email: \S/),
    );
  });

  it("keeps the server's reason when exiting impersonation fails", async () => {
    const reason =
      "The BV-BRC authentication service did not respond.";
    server.use(
      http.post("*/api/auth/su-exit", () =>
        HttpResponse.json({ error: reason, code: "upstream" }, { status: 504 }),
      ),
    );
    const { result } = renderHook(() => useExitImpersonation(), {
      wrapper: wrapper(),
    });

    await result.current();

    expect(toast.error).toHaveBeenCalledWith(
      `Failed to exit impersonation: ${reason}`,
    );
  });
});
