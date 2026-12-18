import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { copilotQueryKeys } from "@/lib/copilot/client";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { reloadCopilotSession, useCopilotSessions } from "../use-copilot-queries";

const sessionId = "11111111-2222-3333-4444-555555555555";

function session(messages: number) {
  return {
    sessionId,
    messages: Array.from({ length: messages }, (_, index) => ({
      id: `m${String(index)}`,
      role: "user",
      content: "Hi",
    })),
    executionMode: "plan",
    activeJobId: null,
  };
}

describe("reloadCopilotSession", () => {
  it("resolves null once the cache holds the fresh session", async () => {
    server.use(
      http.get("*/api/copilot/sessions/:id", () => HttpResponse.json(session(2))),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(copilotQueryKeys.session(sessionId), session(0));

    await expect(reloadCopilotSession(queryClient, sessionId)).resolves.toBeNull();
    expect(
      queryClient.getQueryData<{ messages: unknown[] }>(copilotQueryKeys.session(sessionId))
        ?.messages,
    ).toHaveLength(2);
  });

  it("reports the failure of the reload that superseded it, not the old cache", async () => {
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const sessionGets = vi.fn();
    server.use(
      http.get("*/api/copilot/sessions/:id", async () => {
        sessionGets();
        if (sessionGets.mock.calls.length === 1) {
          await firstGate;
          return HttpResponse.json(session(2));
        }
        return HttpResponse.json(
          { error: "The BV-BRC Copilot service did not respond.", code: "upstream" },
          { status: 500 },
        );
      }),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(copilotQueryKeys.session(sessionId), session(0));

    const first = reloadCopilotSession(queryClient, sessionId);
    await vi.waitFor(() => {
      expect(sessionGets).toHaveBeenCalledTimes(1);
    });
    const second = reloadCopilotSession(queryClient, sessionId);

    await expect(second).resolves.toBe("The BV-BRC Copilot service did not respond.");
    await expect(first).resolves.toBe("The BV-BRC Copilot service did not respond.");
    releaseFirst();
  });

  it("condenses a very long failure of the reload", async () => {
    server.use(
      http.get("*/api/copilot/sessions/:id", () =>
        HttpResponse.json({ error: "x".repeat(500), code: "upstream" }, { status: 500 }),
      ),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(copilotQueryKeys.session(sessionId), session(0));

    await expect(reloadCopilotSession(queryClient, sessionId)).resolves.toBe(
      `${"x".repeat(300)}…`,
    );
  });

  it("does not report fresh after a rating cancels its fetch and writes the old cache", async () => {
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const sessionGets = vi.fn();
    server.use(
      http.get("*/api/copilot/sessions/:id", async () => {
        sessionGets();
        if (sessionGets.mock.calls.length === 1) await firstGate;
        return HttpResponse.json(session(2));
      }),
    );
    const queryClient = new QueryClient();
    const key = copilotQueryKeys.session(sessionId);
    queryClient.setQueryData(key, session(0));

    const reload = reloadCopilotSession(queryClient, sessionId);
    await vi.waitFor(() => {
      expect(sessionGets).toHaveBeenCalledTimes(1);
    });
    // A rating click's optimistic write lands before the reload resumes from the cancel, the order that fooled an update count.
    void queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData(key, session(0));

    await expect(reload).resolves.toBeNull();
    expect(
      queryClient.getQueryData<{ messages: unknown[] }>(key)?.messages,
    ).toHaveLength(2);
    releaseFirst();
  });

  it("starts a new fetch when its fetch is cancelled with nothing cached", async () => {
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const sessionGets = vi.fn();
    server.use(
      http.get("*/api/copilot/sessions/:id", async () => {
        sessionGets();
        if (sessionGets.mock.calls.length === 1) await firstGate;
        return HttpResponse.json(session(2));
      }),
    );
    const queryClient = new QueryClient();
    const key = copilotQueryKeys.session(sessionId);

    const reload = reloadCopilotSession(queryClient, sessionId);
    await vi.waitFor(() => {
      expect(sessionGets).toHaveBeenCalledTimes(1);
    });
    await queryClient.cancelQueries({ queryKey: key });

    await expect(reload).resolves.toBeNull();
    expect(sessionGets).toHaveBeenCalledTimes(2);
    expect(
      queryClient.getQueryData<{ messages: unknown[] }>(key)?.messages,
    ).toHaveLength(2);
    releaseFirst();
  });
});

describe("useCopilotSessions", () => {
  function summaries(ids: string[]) {
    return ids.map((id) => ({
      sessionId: id,
      title: `Chat ${id}`,
      createdAt: null,
      lastModified: null,
      messageCount: 1,
      executionMode: "plan",
      activeJobId: null,
    }));
  }

  it("asks for the next page from the number of chats loaded so far, and stops when the server has no more", async () => {
    // Pages shorter than the page size: the offset counts what arrived, not pages × limit.
    const pages = [
      { sessions: summaries(["a", "b", "c"]), total: 6, hasMore: true },
      { sessions: summaries(["d", "e"]), total: 6, hasMore: true },
      { sessions: summaries(["f"]), total: 6, hasMore: false },
    ];
    const requested: { limit: string | null; offset: string | null }[] = [];
    server.use(
      http.get("*/api/copilot/sessions", ({ request }) => {
        const url = new URL(request.url);
        requested.push({
          limit: url.searchParams.get("limit"),
          offset: url.searchParams.get("offset"),
        });
        return HttpResponse.json(pages[requested.length - 1]);
      }),
    );

    const { result } = renderHook(() => useCopilotSessions(true), {
      wrapper: createQueryClientWrapper(),
    });

    const loadedChats = () =>
      result.current.data?.pages.flatMap((page) =>
        page.sessions.map((chat) => chat.sessionId),
      );

    await waitFor(() => {
      expect(loadedChats()).toEqual(["a", "b", "c"]);
    });
    expect(result.current.hasNextPage).toBe(true);
    await act(() => result.current.fetchNextPage());
    await waitFor(() => {
      expect(loadedChats()).toHaveLength(5);
    });
    await act(() => result.current.fetchNextPage());
    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(false);
    });

    expect(requested).toEqual([
      { limit: "20", offset: "0" },
      { limit: "20", offset: "3" },
      { limit: "20", offset: "5" },
    ]);
    expect(loadedChats()).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
});
