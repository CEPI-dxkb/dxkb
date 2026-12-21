import { act, render, screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { clearAccountCaches } from "@/lib/account-caches";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { stalledBodyUntilAborted } from "@/test-helpers/upstream-failures";
import { CodeMirrorViewer } from "../codemirror-viewer";
import { getLanguageExtension } from "../codemirror-languages";
import { startThemeObserver, viewCache } from "../codemirror-loader";

const mockTriggerDownload = vi.fn();

vi.mock("@/lib/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/utils")>();
  return {
    ...actual,
    triggerDownload: (...args: unknown[]): void => {
      mockTriggerDownload(...args);
    },
  };
});

vi.mock("../codemirror-loader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../codemirror-loader")>();
  return { ...actual, startThemeObserver: vi.fn(actual.startThemeObserver) };
});

vi.mock("../codemirror-languages", () => ({
  getLanguageExtension: vi.fn(() => Promise.resolve(null)),
}));

const flushRaf = () => vi.advanceTimersByTime(16);

beforeEach(() => {
  mockTriggerDownload.mockClear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  // Unmount keeps a finished view in the module-level cache; a later test on the same path would reuse it and send no request.
  viewCache.clear();
});

describe("CodeMirrorViewer", () => {
  it("shows loading state initially", () => {
    server.use(
      http.get("/api/workspace/view/*", () => {
        return new Promise(() => void 0);
      }),
    );

    render(
      <CodeMirrorViewer
        filePath="/user/test.txt"
        fileName="test.txt"
        objectId="obj-1"
      />,
    );

    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });

  describe("when the view route fails", () => {
    const timedOut =
      "The BV-BRC file storage service did not respond (timed out after 30 s).";

    function viewRouteAnswers(...answers: (() => Response)[]) {
      let requests = 0;
      server.use(
        http.get("/api/workspace/view/*", () => {
          const answer = answers[Math.min(requests, answers.length - 1)];
          requests += 1;
          return answer();
        }),
      );
      return { requestCount: () => requests };
    }

    const gatewayTimeout = () =>
      HttpResponse.json({ error: timedOut, code: "upstream" }, { status: 504 });

    it("shows the route's own message for a 504, with Retry", async () => {
      viewRouteAnswers(gatewayTimeout);

      render(
        <CodeMirrorViewer
          filePath="/user/test.txt"
          fileName="test.txt"
          objectId="obj-1"
        />,
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(timedOut);
      expect(
        screen.getByRole("button", { name: "Retry" }),
      ).toBeInTheDocument();
    });

    it("falls back to the status line, with no markup, for a non-JSON body", async () => {
      viewRouteAnswers(
        () =>
          new HttpResponse("<html><body>Bad Gateway</body></html>", {
            status: 502,
            statusText: "Bad Gateway",
            headers: { "Content-Type": "text/html" },
          }),
      );

      render(
        <CodeMirrorViewer
          filePath="/user/test.txt"
          fileName="test.txt"
          objectId="obj-1"
        />,
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("HTTP 502 Bad Gateway");
      expect(alert).not.toHaveTextContent("<html>");
    });

    it("condenses a very long message", async () => {
      viewRouteAnswers(() =>
        HttpResponse.json(
          { error: "x".repeat(500), code: "upstream" },
          { status: 500 },
        ),
      );

      render(
        <CodeMirrorViewer
          filePath="/user/test.txt"
          fileName="test.txt"
          objectId="obj-1"
        />,
      );

      const text = (await screen.findByRole("alert")).textContent;
      expect(text).toContain("x".repeat(300) + "…");
      expect(text).not.toContain("x".repeat(301));
    });

    it("drops the cached view when the setup throws after caching it", async () => {
      viewRouteAnswers(() => HttpResponse.text("hello"));
      // Relies on codeMirror.startThemeObserver() running after viewCache.set and outside the inner try, so the error reaches the outer .catch; if that call moves, this test would pass vacuously.
      vi.mocked(startThemeObserver).mockImplementationOnce(() => {
        throw new Error("theme observer failed");
      });

      render(
        <CodeMirrorViewer
          filePath="/user/test.txt"
          fileName="test.txt"
          objectId="obj-1"
        />,
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "theme observer failed",
      );
      await waitFor(() => {
        expect(viewCache.has("obj-1:/user/test.txt")).toBe(false);
      });
    });

    it("Retry refetches the file in place, without reloading the page", async () => {
      const route = viewRouteAnswers(gatewayTimeout, () =>
        HttpResponse.text("hello"),
      );
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        <CodeMirrorViewer
          filePath="/user/test.txt"
          fileName="test.txt"
          objectId="obj-1"
        />,
      );

      await user.click(await screen.findByRole("button", { name: "Retry" }));

      await waitFor(() => {
        expect(route.requestCount()).toBe(2);
      });
      await waitFor(() => {
        flushRaf();
        expect(document.querySelector(".cm-content")).toHaveTextContent(
          "hello",
        );
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      await settleBackgroundWork();
      expect(route.requestCount()).toBe(2);
    });
  });

  it("shows truncation banner for files exceeding threshold", async () => {
    server.use(
      http.get("/api/workspace/view/*", () => {
        const chunkSize = 1024 * 1024;
        const totalChunks = 51;
        const chunk = new Uint8Array(chunkSize).fill(65);

        const stream = new ReadableStream({
          start(controller) {
            for (let i = 0; i < totalChunks; i++) {
              controller.enqueue(chunk);
            }
            controller.close();
          },
        });

        return new HttpResponse(stream, {
          headers: { "Content-Length": String(chunkSize * totalChunks) },
        });
      }),
    );

    render(
      <CodeMirrorViewer
        filePath="/user/large.json"
        fileName="large.json"
        objectId="obj-1"
        fileSize={100 * 1024 * 1024}
      />,
    );

    flushRaf();

    await waitFor(() => {
      expect(screen.getByText(/Preview truncated to/)).toBeInTheDocument();
    });

    expect(
      screen.getAllByText(/10\.0 MB of 100\.0 MB/).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("button", { name: "Download full file" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Download full file"));
    expect(mockTriggerDownload).toHaveBeenCalledWith(
      "/api/workspace/view/user/large.json",
    );
  });

  it("does not show truncation banner for small files", async () => {
    const content = "hello world";

    server.use(
      http.get("/api/workspace/view/*", () => {
        return new HttpResponse(content, {
          headers: { "Content-Type": "text/plain" },
        });
      }),
    );

    render(
      <CodeMirrorViewer
        filePath="/user/small.txt"
        fileName="small.txt"
        objectId="obj-1"
        fileSize={content.length}
      />,
    );

    flushRaf();

    await waitFor(() => {
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
    });

    expect(screen.queryByText(/Preview truncated/)).not.toBeInTheDocument();
    expect(screen.queryByText("Download full file")).not.toBeInTheDocument();
  });

  describe("reopening a file", () => {
    function viewRoute(...answers: ((request: Request) => Response)[]) {
      const requests: Request[] = [];
      server.use(
        http.get("/api/workspace/view/*", ({ request }) => {
          const answer = answers[Math.min(requests.length, answers.length - 1)];
          requests.push(request);
          return answer(request);
        }),
      );
      return requests;
    }

    async function waitForText(text: string) {
      await waitFor(() => {
        flushRaf();
        expect(document.querySelector(".cm-content")).toHaveTextContent(text);
      });
    }

    it("shows a finished file again from memory, without a second request", async () => {
      const requests = viewRoute(() => HttpResponse.text("hello again"));

      const first = render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );
      await waitForText("hello again");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });
      first.unmount();

      render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );

      await waitForText("hello again");
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      await settleBackgroundWork();
      expect(requests).toHaveLength(1);
    });

    it("keeps a truncated file's banner when it is shown again from memory", async () => {
      const chunk = new Uint8Array(1024 * 1024).fill(65);
      const requests = viewRoute(
        () =>
          new HttpResponse(
            new ReadableStream({
              start(controller) {
                for (let index = 0; index < 11; index++) controller.enqueue(chunk);
                controller.close();
              },
            }),
          ),
      );
      const props = {
        filePath: "/user/huge.log",
        fileName: "huge.log",
        objectId: "obj-1",
        fileSize: 40 * 1024 * 1024,
      };

      const first = render(<CodeMirrorViewer {...props} />);
      flushRaf();
      expect(await screen.findByText(/Preview truncated to/)).toBeInTheDocument();
      first.unmount();

      render(<CodeMirrorViewer {...props} />);

      expect(await screen.findByText(/Preview truncated to/)).toHaveTextContent(
        /10\.0 MB of 40\.0 MB/,
      );
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      await settleBackgroundWork();
      expect(requests).toHaveLength(1);
    });

    it("aborts a half-loaded file on close and loads it afresh when reopened", async () => {
      const requests = viewRoute(
        (request) => stalledBodyUntilAborted({ request }),
        () => HttpResponse.text("complete text"),
      );

      const first = render(
        <CodeMirrorViewer
          filePath="/user/stream.txt"
          fileName="stream.txt"
          objectId="obj-1"
        />,
      );
      await waitForText("partial");
      first.unmount();

      expect(requests[0]?.signal.aborted).toBe(true);

      render(
        <CodeMirrorViewer
          filePath="/user/stream.txt"
          fileName="stream.txt"
          objectId="obj-1"
        />,
      );

      await waitForText("complete text");
      expect(requests).toHaveLength(2);
    });

    it("reads the file again after an account change, not from memory", async () => {
      const requests = viewRoute(
        () => HttpResponse.text("first account"),
        () => HttpResponse.text("second account"),
      );

      const first = render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );
      await waitForText("first account");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });
      first.unmount();

      clearAccountCaches();
      expect(viewCache.size).toBe(0);

      render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );

      await waitForText("second account");
      expect(requests).toHaveLength(2);
    });

    it("reads a shown file again under the new account when the cache is cleared", async () => {
      const requests = viewRoute(
        () => HttpResponse.text("first account"),
        () => HttpResponse.text("second account"),
      );

      render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );
      await waitForText("first account");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });

      act(() => {
        clearAccountCaches();
      });

      await waitForText("second account");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });
      expect(requests).toHaveLength(2);
    });

    it("does not read a shown file again when the account signs out", async () => {
      const requests = viewRoute(() => HttpResponse.text("signing out"));

      const { unmount } = render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );
      await waitForText("signing out");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });

      act(() => {
        clearAccountCaches({ signingOut: true });
      });
      await settleBackgroundWork();

      expect(requests).toHaveLength(1);
      expect(viewCache.size).toBe(0);
      unmount();
      await settleBackgroundWork();
      expect(viewCache.size).toBe(0);
    });

    it("aborts a half-read file when the cache is cleared and reads it again", async () => {
      let releaseSecond!: () => void;
      const secondHeld = new Promise<void>((resolve) => {
        releaseSecond = resolve;
      });
      const requests: Request[] = [];
      server.use(
        http.get("/api/workspace/view/*", async ({ request }) => {
          requests.push(request);
          if (requests.length === 1) return new Promise<Response>(() => void 0);
          await secondHeld;
          return HttpResponse.text("after the change");
        }),
      );

      render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );
      await waitFor(() => {
        expect(requests).toHaveLength(1);
      });

      act(() => {
        clearAccountCaches();
      });

      expect(requests[0]?.signal.aborted).toBe(true);
      await waitFor(() => {
        expect(requests).toHaveLength(2);
      });
      expect(screen.getByText("Loading...")).toBeInTheDocument();

      releaseSecond();

      await waitForText("after the change");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(requests).toHaveLength(2);
      await settleBackgroundWork();
      expect(viewCache.has("obj-1:/user/notes.txt")).toBe(true);
    });

    it("reads a new object at the same path instead of showing the old one's text", async () => {
      const requests = viewRoute(
        () => HttpResponse.text("old object"),
        () => HttpResponse.text("new object"),
      );

      const { rerender } = render(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-1"
        />,
      );
      await waitForText("old object");
      await waitFor(() => {
        expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      });

      rerender(
        <CodeMirrorViewer
          filePath="/user/notes.txt"
          fileName="notes.txt"
          objectId="obj-2"
        />,
      );

      await waitForText("new object");
      expect(requests).toHaveLength(2);
    });
  });

  it("opens a large JSON file with its blocks folded", async () => {
    const actualLanguages = await vi.importActual<
      typeof import("../codemirror-languages")
    >("../codemirror-languages");
    vi.mocked(getLanguageExtension).mockImplementationOnce(
      actualLanguages.getLanguageExtension,
    );
    server.use(
      http.get("/api/workspace/view/*", () =>
        HttpResponse.text('{\n  "sample": {\n    "reads": 120\n  }\n}\n'),
      ),
    );

    render(
      <CodeMirrorViewer
        filePath="/user/big.json"
        fileName="big.json"
        objectId="obj-1"
        fileSize={20 * 1024 * 1024}
        foldable
        startFolded
      />,
    );

    await waitFor(() => {
      flushRaf();
      expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
      expect(document.querySelector(".cm-content")).toHaveTextContent("{…}");
    });
    expect(document.querySelector(".cm-content")).not.toHaveTextContent(
      "reads",
    );
  });

  it("destroys the late editor and logs nothing when unmounted before language extension resolves", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const destroy = vi.spyOn(EditorView.prototype, "destroy");
    let resolveLanguage!: (value: null) => void;
    vi.mocked(getLanguageExtension).mockImplementationOnce(
      () =>
        new Promise<null>((resolve) => {
          resolveLanguage = resolve;
        }),
    );

    const { unmount } = render(
      <CodeMirrorViewer
        filePath="/user/race.txt"
        fileName="race.txt"
        objectId="obj-1"
      />,
    );

    await waitFor(() => {
      expect(resolveLanguage).toBeTypeOf("function");
    });

    unmount();

    resolveLanguage(null);
    await settleBackgroundWork();

    expect(destroy).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    destroy.mockRestore();
  });
});
