import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import type { ProfilePatch } from "@/lib/auth/types";

import { registerAccountCacheClear } from "@/lib/account-caches";
import { AuthBoundary, useAuth, useAuthActions } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";

const { refreshMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

// A module-level account cache, like the Genome Browser's, which outlives
// `queryClient.clear()`.
const accountCacheClear = vi.fn();
registerAccountCacheClear(accountCacheClear);

const user = { id: "alice", username: "alice", email: "alice@example.test" };
const signupInput = {
  email: "alice@example.test",
  username: "alice",
  first_name: "Alice",
  last_name: "Example",
  password: "password",
  password_repeat: "password",
};

function Wrapper({
  children,
  queryClient,
}: {
  children: ReactNode;
  queryClient: QueryClient;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={user}>{children}</AuthBoundary>
    </QueryClientProvider>
  );
}

describe("AuthBoundary", () => {
  it("requires an AuthBoundary", () => {
    function Consumer() {
      useAuth();
      return null;
    }

    expect(() => render(<Consumer />)).toThrow(
      "useAuth must be used within <AuthBoundary>",
    );
  });

  it("exposes the server-provided user without loading state", () => {
    function Consumer() {
      const auth = useAuth();
      return (
        <span>{auth.isAuthenticated ? auth.user?.username : "guest"}</span>
      );
    }

    const queryClient = new QueryClient();
    render(<Consumer />, {
      wrapper: ({ children }) => (
        <Wrapper queryClient={queryClient}>{children}</Wrapper>
      ),
    });
    expect(screen.getByText("alice")).toBeInTheDocument();
  });

  it.each([
    {
      name: "sign-in",
      route: "/api/auth/sign-in/email",
      answer: user,
      invoke: (actions: ReturnType<typeof useAuthActions>) =>
        actions.signIn({ username: "alice", password: "password" }),
      refreshes: false,
    },
    {
      name: "sign-up",
      route: "/api/auth/sign-up/email",
      answer: user,
      invoke: (actions: ReturnType<typeof useAuthActions>) =>
        actions.signUp(signupInput),
      refreshes: false,
    },
    {
      name: "start impersonation",
      route: "/api/auth/su-login",
      answer: { ...user, username: "bob" },
      invoke: (actions: ReturnType<typeof useAuthActions>) =>
        actions.startImpersonation("bob", "password"),
      refreshes: true,
    },
    {
      name: "exit impersonation",
      route: "/api/auth/su-exit",
      answer: user,
      invoke: (actions: ReturnType<typeof useAuthActions>) =>
        actions.exitImpersonation(),
      refreshes: true,
    },
  ])(
    "clears account cache after $name",
    async ({ route, answer, invoke, refreshes }) => {
      server.use(
        http.post(`*${route}`, () => HttpResponse.json({ user: answer })),
      );
      const queryClient = new QueryClient();
      queryClient.setQueryData(["private"], { secret: true });
      const { result } = renderHook(() => useAuthActions(), {
        wrapper: ({ children }) => (
          <Wrapper queryClient={queryClient}>{children}</Wrapper>
        ),
      });

      await expect(invoke(result.current)).resolves.toEqual(answer);

      expect(queryClient.getQueryData(["private"])).toBeUndefined();
      expect(accountCacheClear).toHaveBeenCalledOnce();
      expect(refreshMock).toHaveBeenCalledTimes(refreshes ? 1 : 0);
    },
  );

  it("invalidates the profile and refreshes after updating it", async () => {
    const sentPatches: unknown[] = [];
    server.use(
      http.post("*/api/auth/profile", async ({ request }) => {
        sentPatches.push(await request.json());
        return HttpResponse.json({ success: true });
      }),
    );
    const patches: ProfilePatch[] = [
      { op: "replace", path: "/first_name", value: "Alicia" },
    ];
    const queryClient = new QueryClient();
    queryClient.setQueryData(["user-profile"], { first_name: "Alice" });
    queryClient.setQueryData(["private"], { secret: true });
    const { result } = renderHook(() => useAuthActions(), {
      wrapper: ({ children }) => (
        <Wrapper queryClient={queryClient}>{children}</Wrapper>
      ),
    });

    await result.current.updateProfile(patches);

    expect(sentPatches).toEqual([patches]);
    expect(queryClient.getQueryState(["user-profile"])?.isInvalidated).toBe(
      true,
    );
    // A profile edit is not an account change: other account data stays.
    expect(queryClient.getQueryState(["private"])?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(["private"])).toEqual({ secret: true });
    expect(accountCacheClear).not.toHaveBeenCalled();
    expect(refreshMock).toHaveBeenCalledOnce();
  });

  it("provides a guest identity without owning route policy", () => {
    function Consumer() {
      const auth = useAuth();
      return <span>{auth.isAuthenticated ? "member" : "guest"}</span>;
    }

    render(
      <AuthBoundary user={null}>
        <Consumer />
      </AuthBoundary>,
    );

    expect(screen.getByText("guest")).toBeInTheDocument();
  });
});
