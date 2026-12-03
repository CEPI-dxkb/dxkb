import { act, render, screen, within } from "@testing-library/react";
import type { MockInstance } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import {
  codeMirrorFoldMarkers,
  codeMirrorLineNumbers,
  codeMirrorText,
  codeMirrorView,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import {
  JobLogTail,
  lineNumberAt,
  revealLoadLimitMs,
  revealWindowMs,
  tailLog,
} from "../job-log-tail";

const stdoutUrl = "/api/services/app-service/jobs/123/stdout";
const stderrUrl = "/api/services/app-service/jobs/123/stderr";

function text(body: string) {
  return new HttpResponse(body, { headers: { "Content-Type": "text/plain" } });
}

/** Serves stdout from `next()` on each request and counts the requests. */
function serveStdout(next: (count: number) => string) {
  const requests = { count: 0 };
  server.use(
    http.get(stdoutUrl, () => {
      requests.count += 1;
      return text(next(requests.count));
    }),
  );
  return requests;
}

function serveStderr(body: string) {
  const requests = { count: 0 };
  server.use(
    http.get(stderrUrl, () => {
      requests.count += 1;
      return text(body);
    }),
  );
  return requests;
}

/** Fake only the polling interval; MSW replies and React's hand-off need a real `setTimeout`. */
function useFakePollTimers() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await settleBackgroundWork();
  });
}

/**
 * Checks that the gutter numbers the lines of a log whose rows read "log row N" N + 1 (row 0 is line 1), for the last
 * lines CodeMirror has drawn (it opens at the end, and jsdom's missing layout leaves a stray line drawn at the
 * start), and returns the last number drawn.
 */
function expectGutterToNumberRows(log: HTMLElement): string {
  const numbers = codeMirrorLineNumbers(log);
  const drawn = [...log.querySelectorAll(".cm-line")]
    .map((line) => Number(line.textContent.split(" ")[2]) + 1)
    .slice(-numbers.length);
  expect(numbers.length).toBeGreaterThan(1);
  expect(numbers).toEqual(drawn.map(String));
  return numbers[numbers.length - 1];
}

function renderTail(active: boolean) {
  const Wrapper = createQueryClientWrapper();
  const view = render(<JobLogTail jobId="123" active={active} />, {
    wrapper: Wrapper,
  });
  return {
    ...view,
    setActive: (next: boolean) => {
      view.rerender(<JobLogTail jobId="123" active={next} />);
    },
  };
}

describe("lineNumberAt", () => {
  it("is 1 for the first character and counts every line break before the index", () => {
    expect(lineNumberAt("a\nb\nc", 0)).toBe(1);
    expect(lineNumberAt("a\nb\nc", 2)).toBe(2);
    expect(lineNumberAt("a\nb\nc", 4)).toBe(3);
    // A character in the middle of a line is on that line.
    expect(lineNumberAt("abc\ndef", 6)).toBe(2);
  });

  it("counts a line break the way CodeMirror does: \\n, \\r\\n and a lone \\r are one each", () => {
    expect(lineNumberAt("a\r\nb\rc\nd", "a\r\nb\rc\n".length)).toBe(4);
  });
});

describe("tailLog", () => {
  const limit = 65_536;

  it("shows a text of up to 64 KB whole, from line 1", () => {
    const text = "x\n".repeat(limit / 2);
    expect(tailLog(text)).toEqual({ shown: text, truncated: false, firstLine: 1 });
    expect(tailLog("")).toEqual({ shown: "", truncated: false, firstLine: 1 });
  });

  it("numbers a tail that is cut at a line start from the line it starts at", () => {
    // 12,000 rows of 8 characters each with the line break ("r000000\n"): the text is 96,000 characters, so the cut
    // (96,000 - 65,536 = 30,464 = 8 x 3,808) falls exactly on the start of row 3,808, after a line break.
    const rows = Array.from({ length: 12_000 }, (_, i) => `r${String(i).padStart(6, "0")}\n`);
    const text = rows.join("");
    expect(text[30_463]).toBe("\n");
    const { shown, truncated, firstLine } = tailLog(text);

    expect(truncated).toBe(true);
    // Nothing is dropped: the first shown line is row 3,808, which is line 3,809 of the whole log.
    expect(shown.slice(0, 16)).toBe("r003808\nr003809\n");
    expect(shown).toBe(text.slice(30_464));
    expect(firstLine).toBe(3_809);
  });

  it("keeps a cut that already starts a line whole, and numbers it from there", () => {
    // 3 lines of head, then exactly 64 KB that begin at a line start.
    const tail = `${"y".repeat(limit - 1)}\n`.slice(0, limit);
    const text = `one\ntwo\nthree\n${tail}`;
    const result = tailLog(text);

    expect(result.shown).toBe(tail);
    expect(result.firstLine).toBe(4);
  });

  it("drops a half line at the cut and numbers the first whole line after it", () => {
    // Line 1 is cut through, line 2 is the first whole line, which is what shows first.
    const text = `${"a".repeat(70_000)}\nsecond\nthird\n`;
    const result = tailLog(text);

    expect(result.shown).toBe("second\nthird\n");
    expect(result.firstLine).toBe(2);
  });

  it("numbers the cut itself when it holds no line break", () => {
    // One 70,000-character line: its last 64 KB is the first (and only) line shown, which is line 1 of the log.
    const result = tailLog("x".repeat(70_000));

    expect(result.shown).toBe("x".repeat(limit));
    expect(result.firstLine).toBe(1);
  });

  it("numbers a cut that lands inside a later line, when earlier lines were dropped whole", () => {
    // Two lines; the cut lands inside the second, which has no line break after the cut: shown is that part, line 2.
    const text = `first\n${"b".repeat(70_000)}`;
    const result = tailLog(text);

    expect(result.shown).toBe("b".repeat(limit));
    expect(result.firstLine).toBe(2);
  });

  it("counts CRLF line breaks once each", () => {
    // 12,000 rows of 6 characters joined by "\r\n" (8 characters a row): the cut (95,998 - 65,536 = 30,462 = 8 x
    // 3,807 + 6) lands on the "\r" of row 3,807, so that row is dropped and row 3,808 is the first shown.
    const rows = Array.from({ length: 12_000 }, (_, i) => `r${String(i).padStart(5, "0")}`);
    const { shown, firstLine } = tailLog(rows.join("\r\n"));

    expect(shown.slice(0, 14)).toBe("r03808\r\nr03809");
    // Row 3,808 is line 3,809: a "\r\n" counted as two breaks would give 7,617.
    expect(firstLine).toBe(3_809);
  });

  it("starts after the \\n of a CRLF the cut splits, not on it", () => {
    // The same rows and one character more at the end: the cut (95,999 - 65,536 = 30,463 = 8 x 3,807 + 7) sits
    // between the "\r" and the "\n" after row 3,807, so that "\n" still ends row 3,807 and is not shown.
    const rows = Array.from({ length: 12_000 }, (_, i) => `r${String(i).padStart(5, "0")}`);
    const text = `${rows.join("\r\n")}x`;
    expect(text.slice(30_462, 30_464)).toBe("\r\n");
    const { shown, firstLine } = tailLog(text);

    expect(shown.slice(0, 14)).toBe("r03808\r\nr03809");
    expect(firstLine).toBe(3_809);
  });

  describe("a log whose lines end in a lone \\r", () => {
    // 12,000 rows of 6 characters, each ended by "\r" (7 characters a row): the text is 84,000 characters.
    const rows = Array.from({ length: 12_000 }, (_, i) => `r${String(i).padStart(5, "0")}\r`);
    const text = rows.join("");

    it("drops the half line at a cut inside a row and starts at the next one", () => {
      // The cut (84,000 - 65,536 = 18,464 = 7 x 2,637 + 5) lands inside row 2,637.
      const { shown, firstLine } = tailLog(text);

      expect(shown.slice(0, 14)).toBe("r02638\rr02639\r");
      // Row 2,638 is line 2,639.
      expect(firstLine).toBe(2_639);
    });

    it("keeps a cut that starts a row whole", () => {
      // A last line "a\n" puts the cut (84,002 - 65,536 = 18,466 = 7 x 2,638) right after the "\r" ending row 2,637.
      const { shown, firstLine } = tailLog(`${text}a\n`);

      expect(shown).toBe(`${text.slice(18_466)}a\n`);
      expect(shown.slice(0, 14)).toBe("r02638\rr02639\r");
      expect(firstLine).toBe(2_639);
    });
  });
});

describe("JobLogTail", () => {
  it("opens standard output for an active job and keeps the error output collapsed", async () => {
    serveStdout(() => "Starting BLAST\nSearching 10 queries\n");
    const stderrRequests = serveStderr("warning");

    renderTail(true);

    // The file viewer's CodeMirror text, in a named region.
    const log = await findCodeMirrorText("Standard output log");
    expect(log).toHaveTextContent("Searching 10 queries");
    // A screen reader must not read a growing log aloud.
    expect(log).toHaveAttribute("aria-live", "off");
    expect(
      within(log).getByRole("textbox", { name: "Standard output log" }),
    ).toHaveAttribute("tabindex", "0");
    // Unwrapped, as the log has always been here.
    expect(codeMirrorView(log).contentDOM).not.toHaveClass("cm-lineWrapping");
    expect(
      screen.getByRole("button", { name: "Standard output" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("button", { name: "Error output" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("region", { name: "Error output log" }),
    ).toBeNull();
    await settleBackgroundWork();
    expect(stderrRequests.count).toBe(0);
  });

  it("loads the error output when it is expanded", async () => {
    serveStdout(() => "out");
    serveStderr("Traceback\nValueError: bad input\n");

    renderTail(true);
    await userEvent.click(screen.getByRole("button", { name: "Error output" }));

    expect(
      await screen.findByRole("region", { name: "Error output log" }),
    ).toHaveTextContent("ValueError: bad input");
  });

  it("keeps both outputs collapsed for a finished job until one is opened", async () => {
    const stdoutRequests = serveStdout(() => "done");

    renderTail(false);

    expect(
      screen.getByRole("button", { name: "Standard output" }),
    ).toHaveAttribute("aria-expanded", "false");
    await settleBackgroundWork();
    expect(stdoutRequests.count).toBe(0);

    await userEvent.click(
      screen.getByRole("button", { name: "Standard output" }),
    );
    expect(
      await screen.findByRole("region", { name: "Standard output log" }),
    ).toHaveTextContent("done");
  });

  it("says when there is no output yet instead of showing an empty log", async () => {
    serveStdout(() => "");

    renderTail(true);

    expect(await screen.findByText("No output yet.")).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Standard output log" }),
    ).toBeNull();
  });

  it("says no output yet, not an error, while the job service has no log file (404)", async () => {
    const user = userEvent.setup();
    server.use(
      http.get(stdoutUrl, () =>
        HttpResponse.json(
          { error: "not found", code: "not_found" },
          { status: 404 },
        ),
      ),
      http.get(stderrUrl, () =>
        HttpResponse.json(
          { error: "not found", code: "not_found" },
          { status: 404 },
        ),
      ),
    );

    renderTail(true);

    expect(await screen.findByText("No output yet.")).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Error output" }));
    expect(await screen.findAllByText("No output yet.")).toHaveLength(2);
    expect(screen.queryByText(/Could not load/)).toBeNull();
  });

  it("shows only the last 64 KB, starting at a line boundary", async () => {
    const head = "PARAMS DUMP " + "x".repeat(70_000) + "\n";
    const tail = Array.from({ length: 2_000 }, (_, i) => `hit line ${String(i)}`).join("\n");
    serveStdout(() => head + tail);

    renderTail(true);

    const log = await findCodeMirrorText("Standard output log");
    const shown = codeMirrorText(log);
    expect(shown.length).toBeLessThanOrEqual(65_536);
    expect(shown).not.toContain("PARAMS DUMP");
    expect(shown.startsWith("hit line ")).toBe(true);
    expect(shown.endsWith("hit line 1999")).toBe(true);
    expect(screen.getByText("Showing the last 64 KB.")).toBeInTheDocument();
  });

  it("numbers the lines of a tail from the line it starts at in the whole log", async () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => `log row ${String(i)}`);
    serveStdout(() => rows.join("\n"));

    renderTail(true);

    const log = await findCodeMirrorText("Standard output log");
    // The tail dropped its first rows...
    expect(codeMirrorText(log)).not.toContain("log row 0\n");
    // ...yet the gutter counts the log's own lines: its last row is line 20,000, and every drawn row agrees.
    expect(expectGutterToNumberRows(log)).toBe("20000");
  });

  it("numbers a short log from 1", async () => {
    serveStdout(() => "Starting BLAST\nSearching 10 queries\n");

    renderTail(true);

    const log = await findCodeMirrorText("Standard output log");
    expect(codeMirrorLineNumbers(log)).toEqual(["1", "2", "3"]);
    expect(codeMirrorFoldMarkers(log)).toEqual([]);
  });

  it("keeps the first line of the cut when the cut already starts at a line", async () => {
    const lines: string[] = [];
    let length = 0;
    for (let i = 0; length < 65_536; i += 1) {
      const line = `hit line ${String(i)}`;
      lines.push(line);
      length += line.length + 1;
    }
    // The last 64 KB of the rows begin mid-row; put them right after the head's line break, so the cut starts right
    // there and is kept whole, that partial row included (it is not dropped as a half line).
    const tail = lines.join("\n").slice(-65_536);
    const partialRow = tail.slice(0, tail.indexOf("\n"));
    serveStdout(() => `PARAMS DUMP ${"x".repeat(100)}\n${tail}`);

    renderTail(true);

    const log = await findCodeMirrorText("Standard output log");
    expect(codeMirrorText(log)).toBe(tail);
    expect(codeMirrorText(log).startsWith(`${partialRow}\n`)).toBe(true);
  });

  it("keeps the whole cut of a log with no line breaks", async () => {
    serveStdout(() => "x".repeat(70_000));

    renderTail(true);

    const log = await findCodeMirrorText("Standard output log");
    expect(codeMirrorText(log)).toBe("x".repeat(65_536));
  });

  it("does not claim truncation for a short log", async () => {
    serveStdout(() => "short log");

    renderTail(true);

    await screen.findByRole("region", { name: "Standard output log" });
    expect(screen.queryByText("Showing the last 64 KB.")).toBeNull();
  });

  it("shows the real error with a Retry, and recovers on retry", async () => {
    const message =
      "Failed to fetch stdout for job 123: The BV-BRC job service did not respond";
    server.use(
      http.get(stdoutUrl, () =>
        HttpResponse.json({ error: message, code: "upstream_timeout" }, { status: 504 }),
      ),
    );

    renderTail(true);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);

    serveStdout(() => "Recovered log line");
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("region", { name: "Standard output log" }),
    ).toHaveTextContent("Recovered log line");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("fetches the final lines once when the job leaves the active statuses", async () => {
    serveStdout(() => "line while running");

    const { setActive } = renderTail(true);
    expect(
      await screen.findByRole("region", { name: "Standard output log" }),
    ).toHaveTextContent("line while running");

    const finalRequests = serveStdout(() => "line while running\nfinal line");
    setActive(false);

    expect(await screen.findByText(/final line/)).toBeInTheDocument();
    await settleBackgroundWork();
    expect(finalRequests.count).toBe(1);
  });

  it("fetches the final lines when the job finishes while the first read is still unanswered", async () => {
    // The first read was sent while the job ran and is answered only after it finished, with the text it had then.
    const { promise: firstReadHeld, resolve: answerFirstRead } =
      Promise.withResolvers<undefined>();
    const requests = { count: 0 };
    server.use(
      http.get(stdoutUrl, async () => {
        requests.count += 1;
        if (requests.count === 1) {
          await firstReadHeld;
          return text("line while running");
        }
        return text("line while running\nfinal line");
      }),
    );

    const { setActive } = renderTail(true);
    await vi.waitFor(() => {
      expect(requests.count).toBe(1);
    });
    setActive(false);
    answerFirstRead(undefined);

    expect(await screen.findByText(/final line/)).toBeInTheDocument();
    await settleBackgroundWork();
    expect(requests.count).toBe(2);
    expect(
      codeMirrorText(await findCodeMirrorText("Standard output log")),
    ).toBe("line while running\nfinal line");
  });

  it("refreshes an output cached before the page opened on an already finished job", async () => {
    // The Jobs panel (or an earlier visit) cached the output for 60 s, without the lines written last.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(["job-output", "123", "stdout"], "cached line");
    const requests = serveStdout(() => "fresh line");
    render(
      <QueryClientProvider client={queryClient}>
        <JobLogTail jobId="123" active={false} />
      </QueryClientProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Standard output" }),
    );

    expect(await screen.findByText(/fresh line/)).toBeInTheDocument();
    expect(requests.count).toBe(1);
  });

  describe("scrolling an opened output into view", () => {
    // jsdom has a no-op `scrollIntoView` (vitest.setup.ts); these tests watch it.
    let scrollIntoView: MockInstance<Element["scrollIntoView"]>;
    beforeEach(() => {
      scrollIntoView = vi
        .spyOn(Element.prototype, "scrollIntoView")
        .mockImplementation(() => undefined);
    });
    afterEach(() => {
      scrollIntoView.mockRestore();
    });

    /** The element a `scrollIntoView` call was made on. */
    function scrolledElement(call: number): HTMLElement {
      const element: unknown = scrollIntoView.mock.contexts[call];
      if (!(element instanceof HTMLElement)) throw new Error("not scrolled");
      return element;
    }

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms));

    /** Serves stdout (a log, or a failure) only once `release()` is called, so a test can hold the output back. */
    function holdStdout(respond: () => Response) {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.get(stdoutUrl, async () => {
          await gate;
          return respond();
        }),
      );
      return release;
    }

    const serveDone = () => text("done");

    it("scrolls the section the reader opens into view, the toggle with the output, the least it takes", async () => {
      serveStdout(() => "done");

      renderTail(false);
      expect(scrollIntoView).not.toHaveBeenCalled();
      await userEvent.click(
        screen.getByRole("button", { name: "Standard output" }),
      );
      const log = await screen.findByRole("region", {
        name: "Standard output log",
      });

      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      // The section's root, not only its panel: with a long log taller than the screen, `nearest` on the panel alone
      // would push the toggle above the top edge.
      const root = scrolledElement(0);
      expect(root).toHaveAttribute("data-slot", "collapsible");
      expect(root).toContainElement(
        screen.getByRole("button", { name: "Standard output" }),
      );
      expect(root).toContainElement(log);
    });

    it.each([
      {
        outcome: "lands",
        respond: serveDone,
        settledPanel: () =>
          screen.findByRole("region", { name: "Standard output log" }),
      },
      {
        outcome: "fails to load",
        respond: () =>
          HttpResponse.json({ error: "Job service is down" }, { status: 500 }),
        settledPanel: () => screen.findByRole("alert"),
      },
    ])(
      "scrolls to the section again when its output $outcome after the first scrolls have finished",
      async ({ respond, settledPanel }) => {
        const release = holdStdout(respond);

        renderTail(false);
        await userEvent.click(
          screen.getByRole("button", { name: "Standard output" }),
        );
        // The scrolls that follow the panel's growth run for the reveal window; the output is still on its way.
        await sleep(revealWindowMs + 100);
        const whileLoading = scrollIntoView.mock.calls.length;
        expect(whileLoading).toBeGreaterThan(0);
        expect(
          screen.getByRole("status", { name: "Loading the standard output" }),
        ).toBeInTheDocument();

        release();
        await settledPanel();

        await vi.waitFor(() => {
          expect(scrollIntoView.mock.calls.length).toBeGreaterThan(whileLoading);
        });
        expect(scrolledElement(scrollIntoView.mock.calls.length - 1)).toBe(
          scrolledElement(0),
        );
      },
    );

    it("does not scroll to an output that lands after the limit, which the reader has likely moved on from", async () => {
      const release = holdStdout(serveDone);

      renderTail(false);
      await userEvent.click(
        screen.getByRole("button", { name: "Standard output" }),
      );
      await sleep(revealLoadLimitMs + 100);
      const whileLoading = scrollIntoView.mock.calls.length;

      release();
      await screen.findByRole("region", { name: "Standard output log" });
      await settleBackgroundWork();
      await sleep(revealWindowMs + 100);

      expect(scrollIntoView).toHaveBeenCalledTimes(whileLoading);
    });

    it("scrolls the error output when the reader opens it, whatever is open above it", async () => {
      serveStdout(() => "out");
      serveStderr("Traceback\nValueError");

      renderTail(true);
      await screen.findByRole("region", { name: "Standard output log" });
      await settleBackgroundWork();
      scrollIntoView.mockClear();

      await userEvent.click(screen.getByRole("button", { name: "Error output" }));
      const errorLog = await screen.findByRole("region", {
        name: "Error output log",
      });

      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      const root = scrolledElement(0);
      expect(root).toContainElement(errorLog);
      expect(root).toContainElement(
        screen.getByRole("button", { name: "Error output" }),
      );
      expect(root).not.toContainElement(
        screen.getByRole("region", { name: "Standard output log" }),
      );
    });

    it("does not scroll when an active job opens its standard output by default, nor as it updates", async () => {
      serveStdout((count) => `poll ${String(count)}`);

      const { setActive } = renderTail(true);
      await screen.findByRole("region", { name: "Standard output log" });
      await settleBackgroundWork();
      // A re-render with the same props and the job finishing (which refetches the log) are not the reader opening it.
      setActive(false);
      await settleBackgroundWork();

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it("does not scroll when the reader closes a section", async () => {
      serveStdout(() => "done");

      renderTail(false);
      await userEvent.click(
        screen.getByRole("button", { name: "Standard output" }),
      );
      await screen.findByRole("region", { name: "Standard output log" });
      await vi.waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalled();
      });
      // The scrolls end with the reveal window; the count is read after it.
      await settleBackgroundWork();
      await sleep(revealWindowMs + 100);
      const afterOpen = scrollIntoView.mock.calls.length;

      await userEvent.click(
        screen.getByRole("button", { name: "Standard output" }),
      );
      await settleBackgroundWork();

      expect(scrollIntoView).toHaveBeenCalledTimes(afterOpen);
    });
  });

  describe("live", () => {
    useFakePollTimers();

    it("refetches the open output every 5 s while the job is active", async () => {
      const requests = serveStdout((count) => `poll ${String(count)}`);

      renderTail(true);
      await advance(0);
      expect(requests.count).toBe(1);
      const log = await findCodeMirrorText("Standard output log");
      expect(codeMirrorText(log)).toBe("poll 1");

      await advance(5_000);
      expect(requests.count).toBe(2);
      expect(codeMirrorText(log)).toBe("poll 2");
      // The same editor, given the new text.
      expect(
        screen.getByRole("region", { name: "Standard output log" }),
      ).toBe(log);
    });

    it("renumbers the lines when a growing log passes 64 KB and its tail moves on", async () => {
      const rows = Array.from({ length: 9_000 }, (_, i) => `log row ${String(i)}`);
      serveStdout((count) => rows.slice(0, count === 1 ? 3_000 : 9_000).join("\n"));

      renderTail(true);
      await advance(0);
      const log = await findCodeMirrorText("Standard output log");
      // Under 64 KB: the whole log, counted from line 1.
      expect(codeMirrorText(log).startsWith("log row 0\n")).toBe(true);
      expect(expectGutterToNumberRows(log)).toBe("3000");
      const view = codeMirrorView(log);

      await advance(5_000);
      // Over it: the first rows are gone and the numbers moved on with the text, in the same editor.
      expect(codeMirrorText(log).startsWith("log row 0\n")).toBe(false);
      expect(expectGutterToNumberRows(log)).toBe("9000");
      expect(codeMirrorView(log)).toBe(view);
    });

    it("stops refetching once the job is no longer active", async () => {
      const requests = serveStdout((count) => `poll ${String(count)}`);

      const { setActive } = renderTail(true);
      await advance(0);
      setActive(false);
      await advance(0);
      const afterFinish = requests.count;

      await advance(60_000);
      expect(requests.count).toBe(afterFinish);
    });
  });
});
