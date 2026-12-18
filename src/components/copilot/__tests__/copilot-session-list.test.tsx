import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { CopilotSessionSummary } from "@/lib/copilot/types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { CopilotSessionList } from "../copilot-session-list";

const now = new Date("2026-09-15T12:00:00.000Z").getTime();
const hour = 3_600_000;
const day = 24 * hour;

function session(
  sessionId: string,
  overrides: Partial<CopilotSessionSummary> = {},
): CopilotSessionSummary {
  return {
    sessionId,
    title: `Chat ${sessionId}`,
    createdAt: null,
    lastModified: null,
    messageCount: 2,
    executionMode: "plan",
    activeJobId: null,
    ...overrides,
  };
}

function serveSessions(sessions: CopilotSessionSummary[]) {
  server.use(
    http.get("*/api/copilot/sessions", () =>
      HttpResponse.json({ sessions, total: sessions.length, hasMore: false }),
    ),
  );
}

function listProps() {
  return {
    currentSessionId: null,
    onSelect: vi.fn(),
    onDeletedCurrent: vi.fn(),
  };
}

async function rowFor(sessionId: string): Promise<HTMLElement> {
  const list = await screen.findByRole("list", { name: "Your chats" });
  const title = within(list).getByText(`Chat ${sessionId}`);
  const row = title.closest("li");
  if (!row) throw new Error(`no row for ${sessionId}`);
  return row;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CopilotSessionList", () => {
  it("writes each chat's age the way the Workspace does", async () => {
    serveSessions([
      session("a", { lastModified: new Date(now - 10_000).toISOString() }),
      session("b", { lastModified: new Date(now - day).toISOString() }),
      session("c", { lastModified: new Date(now - 21 * day).toISOString() }),
      session("d", { lastModified: new Date(now - 60 * day).toISOString() }),
      session("e", { lastModified: new Date(now - 59_000).toISOString() }),
      session("f", { lastModified: new Date(now - 60_000).toISOString() }),
    ]);
    render(<CopilotSessionList {...listProps()} />, {
      wrapper: createQueryClientWrapper(),
    });

    expect(await rowFor("e")).toHaveTextContent("Just now");
    expect(await rowFor("f")).toHaveTextContent("1 minute ago");
    expect(await rowFor("a")).toHaveTextContent("Just now");
    expect(await rowFor("b")).toHaveTextContent("Yesterday");
    expect(await rowFor("c")).toHaveTextContent("3 weeks ago");
    expect(await rowFor("d")).toHaveTextContent("2 months ago");
  });

  it("falls back to the creation time, and shows no age when neither parses", async () => {
    serveSessions([
      session("a", { createdAt: new Date(now - 2 * hour).toISOString() }),
      session("b", { lastModified: "not a date" }),
      session("c"),
    ]);
    render(<CopilotSessionList {...listProps()} />, {
      wrapper: createQueryClientWrapper(),
    });

    expect(await rowFor("a")).toHaveTextContent("2 hours ago");
    expect(await rowFor("b")).not.toHaveTextContent(/ago|now|Yesterday/);
    expect(await rowFor("c")).not.toHaveTextContent(/ago|now|Yesterday/);
  });

  it("reads a time ahead of the clock as just now", async () => {
    serveSessions([
      session("a", { lastModified: new Date(now + 10 * 60_000).toISOString() }),
    ]);
    render(<CopilotSessionList {...listProps()} />, {
      wrapper: createQueryClientWrapper(),
    });

    expect(await rowFor("a")).toHaveTextContent("Just now");
  });

  it("measures every age from the moment the list was read, not from each render", async () => {
    serveSessions([
      session("a", { lastModified: new Date(now - 3 * hour).toISOString() }),
    ]);
    const { rerender } = render(<CopilotSessionList {...listProps()} />, {
      wrapper: createQueryClientWrapper(),
    });
    expect(await rowFor("a")).toHaveTextContent("3 hours ago");

    vi.setSystemTime(now + 40 * day);
    rerender(<CopilotSessionList {...listProps()} />);

    expect(await rowFor("a")).toHaveTextContent("3 hours ago");
  });
});
