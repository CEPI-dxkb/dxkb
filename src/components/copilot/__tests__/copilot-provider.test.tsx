import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { usePathname } from "next/navigation";
import type { ComponentType, PropsWithChildren } from "react";
import { useCopilotChat } from "@/hooks/copilot/use-copilot-chat";
import { copilotPagePath } from "@/lib/copilot/paths";
import { startCopilotTurn } from "@/lib/copilot/turn";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { CopilotProvider, useCopilot } from "../copilot-provider";
import { fakeChat } from "./fixtures/fake-copilot";

const { mockAuth, runtimeGate } = vi.hoisted(() => {
  const authState: { user: { username: string } | null } = {
    user: { username: "alice" },
  };
  const gateState: { paused: boolean; release: (() => void) | null } = {
    paused: false,
    release: null,
  };
  return { mockAuth: authState, runtimeGate: gateState };
});

vi.mock("next/dynamic", async () => {
  const React = await import("react");
  return {
    default: <P extends object>(loader: () => Promise<ComponentType<P>>) =>
      function ControlledDynamic(props: P) {
        const [Loaded, setLoaded] = React.useState<ComponentType<P> | null>(
          null,
        );
        React.useEffect(() => {
          let cancelled = false;
          const load = () => {
            void loader().then((Component) => {
              if (!cancelled) setLoaded(() => Component);
            });
          };
          if (runtimeGate.paused) {
            runtimeGate.release = load;
          } else {
            load();
          }
          return () => {
            cancelled = true;
            if (runtimeGate.release === load) runtimeGate.release = null;
          };
        }, []);
        return Loaded ? <Loaded {...props} /> : null;
      },
  };
});

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => mockAuth,
}));
vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));
vi.mock("@/hooks/copilot/use-copilot-chat", () => ({ useCopilotChat: vi.fn() }));

function renderCopilot() {
  const QueryWrapper = createQueryClientWrapper();
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryWrapper>
      <CopilotProvider>{children}</CopilotProvider>
    </QueryWrapper>
  );
  return renderHook(() => useCopilot(), { wrapper });
}

beforeEach(() => {
  mockAuth.user = { username: "alice" };
  runtimeGate.paused = false;
  runtimeGate.release = null;
  vi.mocked(usePathname).mockReturnValue("/jobs");
  vi.mocked(useCopilotChat).mockReset();
  vi.mocked(useCopilotChat).mockReturnValue(fakeChat());
  server.use(
    http.get("*/api/copilot/models", () => HttpResponse.json({ models: [] })),
  );
});

afterEach(() => {
  localStorage.clear();
});

describe("CopilotProvider minimize", () => {
  it("minimizes and restores the open surface", () => {
    const { result } = renderCopilot();
    act(() => {
      result.current.minimize();
    });
    expect(result.current.minimized).toBe(false);

    act(() => {
      result.current.open();
    });
    act(() => {
      result.current.minimize();
    });
    expect(result.current).toMatchObject({ openSurface: "sheet", minimized: true });

    act(() => {
      result.current.restore();
    });
    expect(result.current).toMatchObject({ openSurface: "sheet", minimized: false });
  });

  it("opens the next time open, after a close", () => {
    const { result } = renderCopilot();
    act(() => {
      result.current.open();
    });
    act(() => {
      result.current.minimize();
    });
    act(() => {
      result.current.close();
    });
    expect(result.current).toMatchObject({ openSurface: null, minimized: false });

    act(() => {
      result.current.open();
    });
    expect(result.current.minimized).toBe(false);
  });

  it("opens another surface open", () => {
    const { result } = renderCopilot();
    act(() => {
      result.current.open();
    });
    act(() => {
      result.current.minimize();
    });
    act(() => {
      result.current.open("floating");
    });
    expect(result.current).toMatchObject({
      openSurface: "floating",
      preferredSurface: "floating",
      minimized: false,
    });
  });

  it("closes and resets on the full page, and leaving it reopens nothing", () => {
    const { result, rerender } = renderCopilot();
    act(() => {
      result.current.open();
    });
    act(() => {
      result.current.minimize();
    });

    vi.mocked(usePathname).mockReturnValue(copilotPagePath);
    rerender();
    expect(result.current).toMatchObject({ openSurface: null, minimized: false });

    vi.mocked(usePathname).mockReturnValue("/jobs");
    rerender();
    expect(result.current).toMatchObject({ openSurface: null, minimized: false });
  });

  it("marks a turn that ran while minimized as unread until restored", async () => {
    const { result, rerender } = renderCopilot();
    act(() => {
      result.current.open();
    });
    await waitFor(() => {
      expect(useCopilotChat).toHaveBeenCalled();
    });
    act(() => {
      result.current.minimize();
    });
    expect(result.current.unread).toBe(false);

    vi.mocked(useCopilotChat).mockReturnValue(
      fakeChat({
        active: {
          sessionId: "s1",
          turn: { ...startCopilotTurn("t1", "hi"), status: "running" },
          baseCount: 0,
          clarificationAnswers: null,
          hidden: false,
          attachments: [],
        },
      }),
    );
    rerender();
    await waitFor(() => {
      expect(result.current.unread).toBe(true);
    });

    vi.mocked(useCopilotChat).mockReturnValue(fakeChat());
    rerender();
    expect(result.current.unread).toBe(true);

    act(() => {
      result.current.restore();
    });
    expect(result.current.unread).toBe(false);
  });

  it("stays lightweight and never mounts the chat runtime while signed out", async () => {
    mockAuth.user = null;
    const { result } = renderCopilot();
    await vi.dynamicImportSettled();

    expect(result.current).toMatchObject({
      available: false,
      username: null,
      openSurface: null,
      sessionId: null,
      models: [],
      modelsLoading: false,
      model: null,
    });
    expect(useCopilotChat).not.toHaveBeenCalled();
  });
});

describe("CopilotProvider lazy runtime", () => {
  it("does not mount the runtime while closed, and mounts it on the first open", async () => {
    const { result } = renderCopilot();
    await vi.dynamicImportSettled();
    expect(useCopilotChat).not.toHaveBeenCalled();
    expect(result.current.sessionId).toBeNull();

    act(() => {
      result.current.open();
    });
    await waitFor(() => {
      expect(result.current.sessionId).not.toBeNull();
    });
    expect(useCopilotChat).toHaveBeenCalledWith("alice");
  });

  it("mounts the runtime on the full page without opening a surface", async () => {
    vi.mocked(usePathname).mockReturnValue(copilotPagePath);
    const { result } = renderCopilot();
    await waitFor(() => {
      expect(result.current.sessionId).not.toBeNull();
    });
    expect(useCopilotChat).toHaveBeenCalledWith("alice");
  });

  it("keeps the runtime mounted, with its running answer, after the surface closes", async () => {
    const running = fakeChat({
      active: {
        sessionId: "s1",
        turn: { ...startCopilotTurn("t1", "hi"), status: "running" },
        baseCount: 0,
        clarificationAnswers: null,
        hidden: false,
        attachments: [],
      },
    });
    vi.mocked(useCopilotChat).mockReturnValue(running);
    const { result, rerender } = renderCopilot();
    act(() => {
      result.current.open();
    });
    await waitFor(() => {
      expect(result.current.chat.active?.sessionId).toBe("s1");
    });

    act(() => {
      result.current.close();
    });
    expect(result.current.chat.active?.sessionId).toBe("s1");

    // Only a mounted runtime can publish the answer's end.
    vi.mocked(useCopilotChat).mockReturnValue(fakeChat());
    rerender();
    await waitFor(() => {
      expect(result.current.chat.active).toBeNull();
    });
  });

  it("exposes modelsLoading: true while signed in before the runtime publishes, and false while signed out", async () => {
    runtimeGate.paused = true;
    const { result, rerender } = renderCopilot();
    await vi.dynamicImportSettled();

    expect(result.current).toMatchObject({
      available: true,
      models: [],
      modelsLoading: true,
      model: null,
    });
    // Closed: the runtime chunk is not even requested.
    expect(runtimeGate.release).toBeNull();
    expect(useCopilotChat).not.toHaveBeenCalled();

    act(() => {
      result.current.open();
    });
    expect(runtimeGate.release).not.toBeNull();
    expect(result.current.modelsLoading).toBe(true);

    act(() => {
      runtimeGate.release?.();
    });
    await waitFor(() => {
      expect(result.current.modelsLoading).toBe(false);
    });

    mockAuth.user = null;
    rerender();
    expect(result.current).toMatchObject({
      available: false,
      modelsLoading: false,
    });
  });

  it("stores the last chat picked before the lazy runtime loads, and the runtime opens it", async () => {
    runtimeGate.paused = true;
    vi.mocked(usePathname).mockReturnValue(copilotPagePath);
    localStorage.setItem("dxkb-copilot-session:alice", "stored-session");

    const { result } = renderCopilot();
    expect(result.current.sessionId).toBeNull();

    act(() => {
      result.current.newChat();
      result.current.selectSession("first-clicked");
      result.current.selectSession("final-clicked");
    });
    expect(localStorage.getItem("dxkb-copilot-session:alice")).toBe(
      "final-clicked",
    );

    act(() => {
      runtimeGate.release?.();
    });

    await waitFor(() => {
      expect(result.current.sessionId).toBe("final-clicked");
    });
    expect(localStorage.getItem("dxkb-copilot-session:alice")).toBe(
      "final-clicked",
    );
  });

  it("stores a new chat over the stored session before the lazy runtime loads", async () => {
    runtimeGate.paused = true;
    vi.mocked(usePathname).mockReturnValue(copilotPagePath);
    localStorage.setItem("dxkb-copilot-session:alice", "stored-session");
    const dismissError = vi.fn();
    vi.mocked(useCopilotChat).mockReturnValue(fakeChat({ dismissError }));

    const { result } = renderCopilot();

    act(() => {
      result.current.selectSession("ignored-session");
      result.current.newChat();
    });
    const started = localStorage.getItem("dxkb-copilot-session:alice");
    expect(started).not.toBeNull();
    expect(started).not.toBe("stored-session");
    expect(started).not.toBe("ignored-session");

    act(() => {
      runtimeGate.release?.();
    });

    await waitFor(() => {
      expect(result.current.sessionId).toBe(started);
    });
    // No runtime, so no chat error to dismiss yet.
    expect(dismissError).not.toHaveBeenCalled();
  });

  it("clears the chat error when a new chat starts once the runtime runs", async () => {
    localStorage.setItem("dxkb-copilot-session:alice", "stored-session");
    const dismissError = vi.fn();
    vi.mocked(useCopilotChat).mockReturnValue(fakeChat({ dismissError }));
    const { result } = renderCopilot();
    act(() => {
      result.current.open();
    });
    await waitFor(() => {
      expect(result.current.sessionId).toBe("stored-session");
    });

    act(() => {
      result.current.newChat();
    });
    expect(dismissError).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(result.current.sessionId).not.toBe("stored-session");
    });
    expect(localStorage.getItem("dxkb-copilot-session:alice")).toBe(
      result.current.sessionId,
    );
  });

  it("unmounts the runtime on sign-out, and the next account loads its own on its first open", async () => {
    runtimeGate.paused = true;
    localStorage.setItem("dxkb-copilot-session:bob", "bob-stored");

    const { result, rerender } = renderCopilot();
    act(() => {
      result.current.open();
    });
    act(() => {
      result.current.selectSession("alice-clicked");
    });
    // The pick was alice's, so it is kept for her.
    expect(localStorage.getItem("dxkb-copilot-session:alice")).toBe(
      "alice-clicked",
    );

    mockAuth.user = null;
    rerender();
    expect(result.current.modelsLoading).toBe(false);
    expect(runtimeGate.release).toBeNull();

    mockAuth.user = { username: "bob" };
    rerender();
    await vi.dynamicImportSettled();
    expect(result.current.modelsLoading).toBe(true);
    expect(runtimeGate.release).toBeNull();

    act(() => {
      result.current.open();
    });
    act(() => {
      runtimeGate.release?.();
    });

    await waitFor(() => {
      expect(result.current.sessionId).toBe("bob-stored");
    });
    expect(localStorage.getItem("dxkb-copilot-session:bob")).toBe("bob-stored");
    expect(useCopilotChat).not.toHaveBeenCalledWith("alice");
  });

  it("does not load the next account's runtime on a direct switch while closed", async () => {
    const { result, rerender } = renderCopilot();
    act(() => {
      result.current.open();
    });
    await waitFor(() => {
      expect(useCopilotChat).toHaveBeenCalledWith("alice");
    });
    act(() => {
      result.current.close();
    });

    mockAuth.user = { username: "bob" };
    rerender();
    await vi.dynamicImportSettled();
    expect(useCopilotChat).not.toHaveBeenCalledWith("bob");
    expect(result.current).toMatchObject({ sessionId: null, modelsLoading: true });
  });

  it("loads the next account's runtime on a direct switch with the surface open", async () => {
    runtimeGate.paused = true;
    localStorage.setItem("dxkb-copilot-session:bob", "bob-stored");

    const { result, rerender } = renderCopilot();
    act(() => {
      result.current.open();
    });
    act(() => {
      result.current.selectSession("alice-clicked");
    });

    mockAuth.user = { username: "bob" };
    rerender();
    expect(result.current.modelsLoading).toBe(true);

    act(() => {
      runtimeGate.release?.();
    });

    await waitFor(() => {
      expect(result.current.sessionId).toBe("bob-stored");
    });
    expect(localStorage.getItem("dxkb-copilot-session:bob")).toBe("bob-stored");
  });
});
