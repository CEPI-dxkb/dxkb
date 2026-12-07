import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";
import { downloadBlob } from "@/lib/utils";
import { server } from "@/test-helpers/msw-server";
import {
  codeMirrorLineNumbers,
  codeMirrorText,
  codeMirrorView,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { JobLogsView } from "../job-logs-view";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  downloadBlob: vi.fn(),
}));

const stdoutUrl = "/api/services/app-service/jobs/123/stdout";
const stderrUrl = "/api/services/app-service/jobs/123/stderr";

function text(body: string) {
  return new HttpResponse(body, { headers: { "Content-Type": "text/plain" } });
}

function serveLogs(stdout: string, stderr = "") {
  server.use(
    http.get(stdoutUrl, () => text(stdout)),
    http.get(stderrUrl, () => text(stderr)),
  );
}

function renderLogs() {
  return render(<JobLogsView jobId="123" />, {
    wrapper: createQueryClientWrapper(),
  });
}

/** The log of the output on show (the file viewer's CodeMirror text), once it has loaded. */
async function findLog(name = "Standard output log") {
  return findCodeMirrorText(name);
}

beforeEach(() => {
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.mocked(downloadBlob).mockClear();
});

describe("JobLogsView", () => {
  it("shows standard output first, as a log that a screen reader does not read aloud", async () => {
    serveLogs("Starting BLAST\nSearching 10 queries\n", "warning: slow\n");
    renderLogs();

    const log = await findLog();
    expect(log).toHaveTextContent("Searching 10 queries");
    expect(log).toHaveAttribute("aria-live", "off");
    // Its text box is named, read-only and reachable with Tab, so a keyboard can scroll it.
    const textBox = within(log).getByRole("textbox", {
      name: "Standard output log",
    });
    expect(textBox).toHaveAttribute("aria-readonly", "true");
    expect(textBox).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tablist", { name: "Job logs" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Standard output" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Error output" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(
      screen.queryByRole("region", { name: "Error output log" }),
    ).toBeNull();
  });

  it("switches to the error output", async () => {
    const user = userEvent.setup();
    serveLogs("out\n", "Traceback\nValueError: bad input\n");
    renderLogs();
    await findLog();

    await user.click(screen.getByRole("tab", { name: "Error output" }));

    expect(await findLog("Error output log")).toHaveTextContent(
      "ValueError: bad input",
    );
    expect(
      screen.queryByRole("region", { name: "Standard output log" }),
    ).toBeNull();
  });

  it("refreshes an output cached before the view opened, which may predate the job's last lines", async () => {
    // The Jobs panel cached it for 60 s.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(["job-output", "123", "stdout"], "cached line\n");
    serveLogs("fresh line\n");
    render(
      <QueryClientProvider client={queryClient}>
        <JobLogsView jobId="123" />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/fresh line/)).toBeInTheDocument();
  });

  it("shows the final text when the first read, sent before the job finished, is answered after the view opened", async () => {
    // The Jobs panel started this read while the job ran; it is answered with the text it had then, and the
    // refresh on mount must not reuse it (a query with no data would otherwise return the running request).
    const { promise: firstReadHeld, resolve: answerFirstRead } =
      Promise.withResolvers<undefined>();
    const requests = { count: 0 };
    server.use(
      http.get(stdoutUrl, async () => {
        requests.count += 1;
        if (requests.count === 1) {
          await firstReadHeld;
          return text("line while running\n");
        }
        return text("line while running\nfinal line\n");
      }),
      http.get(stderrUrl, () => text("")),
    );
    renderLogs();
    await vi.waitFor(() => {
      expect(requests.count).toBeGreaterThanOrEqual(1);
    });

    answerFirstRead(undefined);

    expect(await screen.findByText(/final line/)).toBeInTheDocument();
    expect(codeMirrorText(await findLog())).toBe(
      "line while running\nfinal line\n",
    );
  });

  describe("while an output loads", () => {
    it("shows a loading status in its place", async () => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.get(stdoutUrl, async () => {
          await gate;
          return text("done\n");
        }),
        http.get(stderrUrl, () => text("")),
      );
      renderLogs();

      expect(
        screen.getByRole("status", { name: "Loading the standard output" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "Standard output log" }),
      ).toBeNull();
      // Nothing to copy or download yet.
      expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();

      release();
      expect(await findLog()).toHaveTextContent("done");
    });
  });

  describe("when an output cannot be loaded", () => {
    it("shows the real message with a Retry that loads it", async () => {
      const user = userEvent.setup();
      server.use(
        http.get(stdoutUrl, () =>
          HttpResponse.json({ error: "Job service is down" }, { status: 500 }),
        ),
        http.get(stderrUrl, () => text("")),
      );
      renderLogs();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not load the standard output");
      expect(alert).toHaveTextContent("Job service is down");
      expect(
        screen.queryByRole("region", { name: "Standard output log" }),
      ).toBeNull();

      server.use(http.get(stdoutUrl, () => text("recovered\n")));
      await user.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(await findLog()).toHaveTextContent("recovered");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("names the error output when that is the one that failed", async () => {
      const user = userEvent.setup();
      server.use(
        http.get(stdoutUrl, () => text("fine\n")),
        http.get(stderrUrl, () =>
          HttpResponse.json({ error: "No such task" }, { status: 500 }),
        ),
      );
      renderLogs();
      await findLog();

      await user.click(screen.getByRole("tab", { name: "Error output" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not load the error output");
      expect(alert).toHaveTextContent("No such task");
    });
  });

  describe("when the job wrote nothing", () => {
    it("says so and leaves Copy and Download off", async () => {
      serveLogs("  \n", "");
      renderLogs();

      expect(
        await screen.findByText("The job wrote no standard output."),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "Standard output log" }),
      ).toBeNull();
      expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
    });

    it("treats a log the service does not have yet (404) as empty, not as a failure", async () => {
      server.use(
        http.get(stdoutUrl, () => text("out\n")),
        http.get(
          stderrUrl,
          () => new HttpResponse("not found", { status: 404 }),
        ),
      );
      const user = userEvent.setup();
      renderLogs();
      await findLog();

      await user.click(screen.getByRole("tab", { name: "Error output" }));

      expect(
        await screen.findByText("The job wrote no error output."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  describe("a log longer than 64 KB", () => {
    const lines = Array.from(
      { length: 10_000 },
      (_, index) => `line ${String(index).padStart(4, "0")}\n`,
    ).join("");

    it("shows its last 64 KB from the start of a line, and says how long it is", async () => {
      serveLogs(lines);
      renderLogs();

      const log = await findLog();
      // 100,000 characters.
      expect(
        screen.getByText("Showing the last 64 KB of 98 KB"),
      ).toBeInTheDocument();
      const shown = codeMirrorText(log);
      expect(shown.length).toBeLessThanOrEqual(65_536);
      // The cut falls inside line 3446; no line shows half.
      expect(shown.startsWith("line 3447\n")).toBe(true);
      expect(shown.endsWith("line 9999\n")).toBe(true);
    });

    it("says a log of a megabyte or more is that long in MB", async () => {
      // 1,572,864 characters.
      serveLogs("x\n".repeat(786_432));
      renderLogs();

      await findLog();
      expect(
        screen.getByText("Showing the last 64 KB of 1.5 MB"),
      ).toBeInTheDocument();
    });

    it("numbers the tail's lines from their place in the whole log, and the error output from 1", async () => {
      const user = userEvent.setup();
      serveLogs(lines, "first\nsecond\n");
      renderLogs();

      const log = await findLog();
      const numbers = codeMirrorLineNumbers(log);
      // 10,000 lines and the closing line break: the tail starts at "line 3447" (the 3,448th line) and its last drawn
      // lines are 10,000 and the empty line after the last break, 10,001, not their count in the 64 KB shown.
      expect(numbers.slice(-2)).toEqual(["10000", "10001"]);

      await user.click(screen.getByRole("tab", { name: "Error output" }));
      expect(
        codeMirrorLineNumbers(await findLog("Error output log")),
      ).toEqual(["1", "2", "3"]);
    });

    it("keeps the first line whole when the cut already falls on a line break", async () => {
      const zeros = "z".repeat(65_536);
      serveLogs(`head\n${zeros}`);
      renderLogs();

      const log = await findLog();
      expect(codeMirrorText(log)).toBe(zeros);
      expect(screen.getByText(/Showing the last 64 KB of/)).toBeInTheDocument();
    });

    it("copies and downloads the whole output, not just the part shown", async () => {
      const user = userEvent.setup();
      serveLogs(lines);
      renderLogs();
      await findLog();

      await user.click(screen.getByRole("button", { name: "Copy" }));
      expect(await navigator.clipboard.readText()).toBe(lines);

      await user.click(screen.getByRole("button", { name: "Download" }));
      const [blob, filename] = vi.mocked(downloadBlob).mock.calls[0];
      expect(filename).toBe("job-123-stdout.txt");
      expect(blob.size).toBe(lines.length);
    });
  });

  it("shows no length note for a log under the limit", async () => {
    serveLogs("short\n");
    renderLogs();
    await findLog();

    expect(screen.queryByText(/Showing the last 64 KB/)).toBeNull();
  });

  describe("Wrap lines", () => {
    it("wraps by default and unwraps when the switch is turned off", async () => {
      const user = userEvent.setup();
      serveLogs("a very long line\n");
      renderLogs();
      const log = await findLog();
      const wrap = screen.getByRole("switch", { name: "Wrap lines" });

      const view = codeMirrorView(log);

      expect(wrap).toBeChecked();
      expect(view.contentDOM).toHaveClass("cm-lineWrapping");

      await user.click(wrap);
      expect(wrap).not.toBeChecked();
      expect(view.contentDOM).not.toHaveClass("cm-lineWrapping");

      await user.click(wrap);
      expect(view.contentDOM).toHaveClass("cm-lineWrapping");
      // In place: the same editor, not a new one.
      expect(codeMirrorView(log)).toBe(view);
    });

    it("applies to the error output too", async () => {
      const user = userEvent.setup();
      serveLogs("out\n", "err\n");
      renderLogs();
      await findLog();
      await user.click(screen.getByRole("switch", { name: "Wrap lines" }));

      await user.click(screen.getByRole("tab", { name: "Error output" }));

      const errorLog = await findLog("Error output log");
      expect(codeMirrorView(errorLog).contentDOM).not.toHaveClass(
        "cm-lineWrapping",
      );
    });
  });

  describe("Copy", () => {
    it("copies the output on show and says so", async () => {
      const user = userEvent.setup();
      serveLogs("out line\n", "err line\n");
      renderLogs();
      await findLog();

      await user.click(screen.getByRole("button", { name: "Copy" }));

      expect(await navigator.clipboard.readText()).toBe("out line\n");
      expect(toast.success).toHaveBeenCalledWith(
        "Standard output copied to clipboard",
      );
    });

    it("copies the error output when that is on show", async () => {
      const user = userEvent.setup();
      serveLogs("out line\n", "err line\n");
      renderLogs();
      await findLog();
      await user.click(screen.getByRole("tab", { name: "Error output" }));
      await findLog("Error output log");

      await user.click(screen.getByRole("button", { name: "Copy" }));

      expect(await navigator.clipboard.readText()).toBe("err line\n");
      expect(toast.success).toHaveBeenCalledWith(
        "Error output copied to clipboard",
      );
    });

    it("says so when the clipboard refuses", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
        new Error("denied"),
      );
      serveLogs("out line\n");
      renderLogs();
      await findLog();

      await user.click(screen.getByRole("button", { name: "Copy" }));

      await vi.waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "Could not copy to the clipboard: denied",
        );
      });
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe("Download", () => {
    it("saves the output on show as a text file named for the job and the stream", async () => {
      const user = userEvent.setup();
      serveLogs("out line\n", "err line\n");
      renderLogs();
      await findLog();

      await user.click(screen.getByRole("button", { name: "Download" }));

      expect(downloadBlob).toHaveBeenCalledTimes(1);
      const [blob, filename] = vi.mocked(downloadBlob).mock.calls[0];
      expect(filename).toBe("job-123-stdout.txt");
      expect(blob.type).toBe("text/plain;charset=utf-8");
      expect(blob.size).toBe("out line\n".length);
    });

    it("names the error output's file for the stream", async () => {
      const user = userEvent.setup();
      serveLogs("out line\n", "err line\n");
      renderLogs();
      await findLog();
      await user.click(screen.getByRole("tab", { name: "Error output" }));
      await findLog("Error output log");

      await user.click(screen.getByRole("button", { name: "Download" }));

      expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe(
        "job-123-stderr.txt",
      );
    });
  });
});
