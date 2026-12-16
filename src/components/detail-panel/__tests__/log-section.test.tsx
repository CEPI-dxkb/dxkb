import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LogSection, logLines } from "../log-section";

function numbered(count: number): string {
  return Array.from({ length: count }, (_, i) => `row ${String(i + 1)}`).join(
    "\n",
  );
}

describe("logLines", () => {
  it("shortens stamps, numbers lines and flags exceptions", () => {
    const { lines, omitted } = logLines(
      "[2026-12-09 09:52:11] start\nRuntimeError: boom",
      2000,
    );
    expect(omitted).toBe(0);
    expect(lines[0]).toMatchObject({ n: 1, time: "09:52:11", text: "start" });
    expect(lines[0].exception).toBe(false);
    expect(lines[1]).toMatchObject({ n: 2, text: "RuntimeError: boom" });
    expect(lines[1].time).toBeUndefined();
    expect(lines[1].exception).toBe(true);
  });

  it("caps a huge log at its last 2,000 lines, numbered as in the whole log", () => {
    const { lines, omitted } = logLines(numbered(5000), 2000);
    expect(omitted).toBe(3000);
    expect(lines).toHaveLength(2000);
    expect(lines[0]).toMatchObject({ n: 3001, text: "row 3001" });
    expect(lines[1999]).toMatchObject({ n: 5000, text: "row 5000" });
  });

  it("does not count the empty line a trailing newline leaves", () => {
    expect(logLines("a\nb\n", 2000).lines).toHaveLength(2);
  });

  it("ends lines at CRLF and a lone CR too, so a CRLF line's stamp still matches", () => {
    const crlf = logLines("[2026-12-09 09:52:11] start\r\nnext\r\n", 2000);
    expect(crlf.lines).toHaveLength(2);
    expect(crlf.lines[0]).toMatchObject({ n: 1, time: "09:52:11", text: "start" });
    expect(crlf.lines[1]).toMatchObject({ n: 2, text: "next" });

    const loneCr = logLines("10%\r50%\r100%\ndone", 2000);
    expect(loneCr.lines.map((line) => [line.n, line.text])).toStrictEqual([
      [1, "10%"],
      [2, "50%"],
      [3, "100%"],
      [4, "done"],
    ]);
  });
});

function renderLog(
  props: Partial<Parameters<typeof LogSection>[0]> & {
    text?: string;
    title?: "Standard output" | "Error output";
  } = {},
) {
  const { text = "line 1\nline 2", ...rest } = props;
  return render(
    <LogSection
      title="Standard output"
      open
      onOpenChange={() => undefined}
      state={{ status: "success", text, retry: () => undefined }}
      downloadName="job-42-stdout.txt"
      {...rest}
    />,
  );
}

// `getAllByRole("listitem")` computes every item's accessibility state, ~0.4 s
// for 2,000 rows here and several times that on a loaded CI runner, which
// pushed the two 2,000-line tests past the 5 s timeout. Count the list's own
// children instead.
function drawnLineCount(): number {
  return screen.getByRole("list", { name: "Standard output" }).children.length;
}

describe("LogSection", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows numbered lines and the line count", () => {
    renderLog();
    expect(screen.getByText("line 2")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Standard output" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Standard output.*2 lines/ })).toBeInTheDocument();
  });

  it("reports a toggle through onOpenChange", async () => {
    const onOpenChange = vi.fn();
    renderLog({ open: false, onOpenChange });
    await userEvent.click(screen.getByRole("button", { name: /Standard output/ }));
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.anything());
  });

  // Draws 2,000 rows: 0.6 s locally but over the default 5 s on a CI runner running under coverage.
  it("past 2,000 lines draws the last 2,000 and downloads the whole log, not another tail", async () => {
    const text = `${numbered(2500)}\r\n`;
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:log");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe("job-42-stdout.txt");
      });
    renderLog({ text });
    // Compacted to its tail (past 16 lines a log is tall); "all" is the 2,000 drawn lines.
    await userEvent.click(
      screen.getByRole("button", { name: "Show all 2,000 lines" }),
    );
    expect(drawnLineCount()).toBe(2000);
    expect(screen.queryByText("row 500")).toBeNull();
    expect(screen.getByText("row 2500")).toBeInTheDocument();
    expect(screen.getByText(/500 earlier lines/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /full log/ })).toBeNull();

    await userEvent.click(
      screen.getByRole("button", { name: "Download full log" }),
    );
    expect(click).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const saved = createObjectURL.mock.calls[0][0] as Blob;
    // The original text, line endings and all.
    expect(await saved.text()).toBe(text);
  }, 30_000);

  it("offers no full-log download for a log within the cap", () => {
    renderLog();
    expect(
      screen.queryByRole("button", { name: "Download full log" }),
    ).toBeNull();
  });

  it("keeps the service's message on a failure and retries", async () => {
    const retry = vi.fn();
    renderLog({
      state: { status: "error", error: "The job service timed out.", retry },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Failed to load output: The job service timed out.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("marks an exception line in the error stream only", () => {
    const { unmount } = renderLog({
      title: "Error output",
      text: "ValueError: bad",
    });
    expect(screen.getByText("ValueError: bad")).toHaveClass("text-destructive");
    unmount();
    renderLog({ text: "ValueError: bad" });
    expect(screen.getByText("ValueError: bad")).not.toHaveClass(
      "text-destructive",
    );
  });

  it("shortens a stamp to its clock time", () => {
    renderLog({ text: "[2026-12-09 09:52:11] start" });
    const time = screen.getByText("09:52:11");
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("title", "2026-12-09 09:52:11");
    expect(screen.getByText("start")).toBeInTheDocument();
  });

  describe("a log taller than 320 px", () => {
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(
        900,
      );
    });

    it("compacts to the last 4 lines and expands from the earlier-lines button", async () => {
      renderLog({ text: numbered(10) });
      expect(screen.getAllByRole("listitem")).toHaveLength(4);
      const earlier = screen.getByRole("button", { name: "6 earlier lines" });
      await userEvent.click(earlier);
      expect(screen.getAllByRole("listitem")).toHaveLength(10);
      expect(screen.queryByRole("button", { name: /earlier lines/ })).toBeNull();
    });
  });

  it("sizes the number gutter to the largest number drawn", () => {
    const { container } = renderLog({ text: numbered(12000) });
    const body = container.querySelector<HTMLElement>('[style*="--log-gutter"]');
    expect(body?.style.getPropertyValue("--log-gutter")).toBe("5ch");
  });

  it("measures a log only while its section is open", () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.closest("[hidden]") ? 0 : 900;
      },
    );
    const props = {
      title: "Standard output" as const,
      onOpenChange: () => undefined,
      state: {
        status: "success" as const,
        text: numbered(10),
        retry: () => undefined,
      },
      downloadName: "job-42-stdout.txt",
    };
    const { rerender } = render(<LogSection {...props} open={false} />);
    rerender(<LogSection {...props} open />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("draws no list for a section never opened in this mount, even with its text cached", () => {
    const { container } = renderLog({ open: false, text: numbered(60) });
    expect(container.querySelector("ol")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Standard output.*60 lines/ }),
    ).toBeInTheDocument();
  });

  it("opens a log of more than 16 lines already compacted, so the panel never measures the whole list", () => {
    // Every row is at least one 20 px line: past 16 lines a log is taller than 320 px whatever
    // wraps, so it is compacted from its first draw rather than after a measure.
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.closest("[hidden]")
          ? 0
          : this.querySelectorAll("li").length * 20;
      },
    );
    const props = {
      title: "Standard output" as const,
      onOpenChange: () => undefined,
      state: {
        status: "success" as const,
        text: numbered(60),
        retry: () => undefined,
      },
      downloadName: "job-42-stdout.txt",
    };
    const { container, rerender } = render(
      <LogSection {...props} open={false} />,
    );
    const drawn = new MutationObserver(() => undefined);
    drawn.observe(container, { childList: true, subtree: true });

    rerender(<LogSection {...props} open />);

    const records = drawn.takeRecords();
    drawn.disconnect();
    const rowsIn = (nodes: Node[]) =>
      nodes.flatMap((node) =>
        node instanceof Element
          ? [...(node.matches("li") ? [node] : []), ...node.querySelectorAll("li")]
          : [],
      );
    const added = rowsIn(records.flatMap((record) => Array.from(record.addedNodes)));
    // A row drawn and removed in the same act would not show in the surviving count.
    const removed = rowsIn(records.flatMap((record) => Array.from(record.removedNodes)));
    expect(removed).toHaveLength(0);
    expect(added).toHaveLength(4);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(
      screen.getByRole("button", { name: "56 earlier lines" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show all 60 lines" }),
    ).toBeInTheDocument();
  });

  describe("closing", () => {
    // The collapsible's height transition (`globals.css`), which jsdom does not load: with it the
    // panel plays an exit (`data-ending-style`) before it hides, as in a browser.
    let style: HTMLStyleElement;
    beforeEach(() => {
      style = document.createElement("style");
      style.textContent =
        '[data-slot="collapsible-content"] { transition-duration: 0.1s; }';
      document.head.append(style);
    });
    afterEach(() => {
      style.remove();
    });

    it("keeps the lines in the panel while it plays its exit", async () => {
      // The panel measures its height to start the exit from; jsdom lays nothing out, and a
      // panel that measures 0 skips the exit.
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
        function (this: HTMLElement) {
          return this.closest("[hidden]") ? 0 : 100;
        },
      );
      const props = {
        title: "Standard output" as const,
        onOpenChange: () => undefined,
        state: {
          status: "success" as const,
          text: numbered(3),
          retry: () => undefined,
        },
        downloadName: "job-42-stdout.txt",
      };
      // Mounted closed, as a job's sections are: the first open draws the list.
      const { container, rerender } = render(
        <LogSection {...props} open={false} />,
      );
      rerender(<LogSection {...props} open />);
      const panel = container.querySelector<HTMLElement>(
        '[data-slot="collapsible-content"]',
      );
      expect(screen.getByRole("list", { name: "Standard output" })).toBeInTheDocument();
      await waitFor(() => {
        expect(panel).not.toHaveAttribute("data-starting-style");
      });

      rerender(<LogSection {...props} open={false} />);
      // The lines stay while the panel closes, so it does not empty before its height eases.
      expect(panel?.querySelector("ol")).not.toBeNull();
      await waitFor(() => {
        expect(panel).toHaveAttribute("data-ending-style");
      });
      expect(panel?.querySelector("ol")).not.toBeNull();
      await waitFor(() => {
        expect(panel).toHaveAttribute("hidden");
      });
      expect(panel).not.toHaveAttribute("data-ending-style");
    });
  });

  it("combines the 2,000-line cap with the 4-line compaction and the expand toggle", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    renderLog({ text: numbered(2500) });
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(
      screen.getByRole("button", { name: "Download full log" }),
    ).toBeInTheDocument();
    const expand = screen.getByRole("button", { name: "Show all 2,000 lines" });
    expect(expand).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(expand);
    expect(drawnLineCount()).toBe(2000);
    expect(
      screen.getByRole("button", { name: "Show the last 4 lines" }),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(
      screen.getByRole("button", { name: "Show the last 4 lines" }),
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("shows a short log whole", () => {
    renderLog({ text: numbered(10) });
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByRole("button", { name: /earlier line/ })).toBeNull();
  });
});
