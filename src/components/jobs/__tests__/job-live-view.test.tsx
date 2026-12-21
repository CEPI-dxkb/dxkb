import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import {
  codeMirrorLineNumbers,
  codeMirrorText,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import {
  createQueryClientHarness,
  createQueryClientWrapper,
} from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { formatTime, getJobResultHref } from "@/lib/jobs/formatting";
import type { JobListItem, JobStatus } from "@/types/workspace";
import { condenseLog, JobLiveView } from "../job-live-view";

// A fake view stands in for "Homology" (a workspace-layout view, as BLAST is) and for "FlowApp" (a flow-layout one).
vi.mock("@/lib/jobs/result-views", async () => {
  const { createElement } = await import("react");
  function FakeResultView({ task }: { task: { id: string } }) {
    return createElement(
      "section",
      { "aria-label": "Fake results" },
      `Results for ${task.id}`,
    );
  }
  const entries = {
    Homology: { component: FakeResultView, layout: "workspace" },
    FlowApp: { component: FakeResultView, layout: "flow" },
  };
  const getJobResultView = (appId: string) =>
    Object.hasOwn(entries, appId)
      ? entries[appId as keyof typeof entries]
      : null;
  return {
    getJobResultView,
    hasJobResultView: (appId: string) => getJobResultView(appId) !== null,
  };
});

const jobUrl = "/api/services/app-service/jobs/123";
const stdoutUrl = `${jobUrl}/stdout`;
const stderrUrl = `${jobUrl}/stderr`;

function task(
  status: JobStatus | (string & {}),
  overrides: Partial<JobListItem> = {},
): JobListItem {
  return {
    id: "123",
    app: "Homology",
    status: status as JobStatus,
    submit_time: "2026-11-25T10:00:00Z",
    owner: "user@bvbrc",
    parameters: { output_path: "/user@bvbrc/home", output_file: "blast1" },
    ...overrides,
  };
}

function text(body: string) {
  return new HttpResponse(body, { headers: { "Content-Type": "text/plain" } });
}

/** Answers each task request with the next entry (a task or a failure), repeating the last; returns the counter. */
function serveTasks(answers: (JobListItem | Response)[]) {
  const requests = { count: 0 };
  server.use(
    http.get(jobUrl, () => {
      const answer = answers[Math.min(requests.count, answers.length - 1)];
      requests.count += 1;
      return answer instanceof Response ? answer.clone() : HttpResponse.json(answer);
    }),
  );
  return requests;
}

function serveLogs(stdout = "", stderr = "") {
  server.use(
    http.get(stdoutUrl, () => text(stdout)),
    http.get(stderrUrl, () => text(stderr)),
  );
}

function renderView() {
  return render(<JobLiveView jobId="123" />, {
    wrapper: createQueryClientWrapper(),
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    await settleBackgroundWork();
  });
}

/** The page's one polite live region for the job's status (loading skeletons are `status` regions too). */
function jobStatusRegion(): HTMLElement {
  const region = document.querySelector('[data-slot="job-status-live-region"]');
  if (!(region instanceof HTMLElement)) {
    throw new Error("No job status live region");
  }
  return region;
}

/** Every live region that speaks of the job's status: there must be exactly one. */
function jobStatusRegions(): Element[] {
  return [...document.querySelectorAll('[role="status"], [aria-live]')].filter(
    (element) =>
      element.getAttribute("data-slot") === "job-status-live-region" ||
      element.textContent.includes("Job status"),
  );
}

/** The job page's frame: the box whose layout the registry's entry picks. */
function frame(): HTMLElement {
  const element = document.querySelector("[data-layout]");
  if (!(element instanceof HTMLElement)) throw new Error("No job page frame");
  return element;
}

/** The value (`dd`) of the flow header's fact (`dt`) named `label`. */
function headerFact(label: string): HTMLElement {
  const term = within(screen.getByRole("banner"))
    .getAllByRole("term")
    .find((element) => element.textContent === label);
  const value = term?.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No ${label} fact`);
  return value;
}

const activeNote =
  "BLAST writes its results when the search finishes. This page updates automatically.";

/** The failed job's excerpt of its error output: a CodeMirror text, named apart from the logs' "Error output log". */
const excerptName = "Last lines of the error output log";

describe("condenseLog", () => {
  it("shows a short log whole, from line 1, without its trailing line break", () => {
    expect(condenseLog("one\ntwo\nthree\n")).toEqual({
      shown: "one\ntwo\nthree",
      firstLine: 1,
    });
  });

  it("keeps the last 20 lines and numbers them from the line they start at in the whole log", () => {
    const lines = Array.from({ length: 200 }, (_, i) => `row ${String(i)}`);
    const { shown, firstLine } = condenseLog(`${lines.join("\n")}\n\n`);

    expect(shown).toBe(lines.slice(180).join("\n"));
    expect(firstLine).toBe(181);
  });

  it("numbers exactly 20 lines from 1: nothing is cut", () => {
    const lines = Array.from({ length: 20 }, (_, i) => `row ${String(i)}`);

    expect(condenseLog(lines.join("\n")).firstLine).toBe(1);
    expect(condenseLog(lines.join("\n")).shown).toBe(lines.join("\n"));
  });

  it("numbers a character-capped tail from the first whole line after the cut", () => {
    // 30 lines of 304 characters: the last 20 (L10-L29) are 6,099 characters. The 4,000-character cap cuts into L16,
    // so the tail starts at L17, the 18th line of the log.
    const lines = Array.from({ length: 30 }, (_, i) => `L${String(i)}:${"x".repeat(300)}`);
    const { shown, firstLine } = condenseLog(lines.join("\n"));

    expect(shown).toBe(lines.slice(17).join("\n"));
    expect(firstLine).toBe(18);
  });

  it("numbers a character-capped tail whose cap falls at a line start from that line", () => {
    // The last 19 of these 20 lines, with their 18 line breaks, are exactly 4,000 characters.
    const lines = [
      `L0:${"x".repeat(300)}`,
      ...Array.from({ length: 18 }, (_, i) => `L${String(i + 1)}:`.padEnd(200, "y")),
      "L19:".padEnd(382, "z"),
    ];
    const head = "earlier 1\nearlier 2\n";
    const { shown, firstLine } = condenseLog(head + lines.join("\n"));

    expect(shown).toBe(lines.slice(1).join("\n"));
    expect(firstLine).toBe(4);
  });

  it("numbers a cap with no line break in reach from the log's own line", () => {
    // One 5,000-character last line after 2 others: the cap shows the end of that line, which is line 3.
    const { shown, firstLine } = condenseLog(`a\nb\n${"e".repeat(5_000)}`);

    expect(shown).toBe("e".repeat(4_000));
    expect(firstLine).toBe(3);
  });

  it("is 1 for a log of one line with no line break at all", () => {
    expect(condenseLog("e".repeat(5_000)).firstLine).toBe(1);
    expect(condenseLog("")).toEqual({ shown: "", firstLine: 1 });
  });
});

describe("JobLiveView", () => {
  describe("with a fake clock", () => {
    beforeEach(() => {
      // `setTimeout` stays real for MSW and React's hand-off of each result.
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      vi.setSystemTime(new Date("2026-11-25T10:02:00Z"));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ["queued", "Queued"],
      ["pending", "Pending"],
    ])(
      "shows a %s job as waiting, with its logs and no results",
      async (status, label) => {
        serveTasks([task(status)]);
        serveLogs("Job queued\n");

        renderView();
        await advance(0);

        expect(
          await screen.findByRole("heading", { level: 1, name: "BLAST job 123" }),
        ).toBeInTheDocument();
        expect(screen.getByText(label)).toBeInTheDocument();
        expect(screen.getByText("2m since submission")).toBeInTheDocument();
        expect(screen.getByText(activeNote)).toBeInTheDocument();
        expect(
          screen.getByRole("button", { name: "Standard output" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Fake results" })).toBeNull();
        expect(
          screen.queryByRole("link", { name: "Open results folder" }),
        ).toBeNull();
        expect(screen.queryByRole("alert")).toBeNull();
      },
    );

    it("ticks the elapsed time every second from the start of a running job and polls every 5 s", async () => {
      const requests = serveTasks([
        task("running", { start_time: "2026-11-25T10:00:55Z" }),
      ]);
      serveLogs("Searching query 4 of 10\n");

      renderView();
      await advance(0);

      expect(await screen.findByText("Running")).toBeInTheDocument();
      // An active job's last fact is Elapsed, counted from the start.
      expect(headerFact("Elapsed")).toHaveTextContent(/^1m 5s since start$/);
      expect(
        codeMirrorText(await findCodeMirrorText("Standard output log")),
      ).toBe("Searching query 4 of 10\n");
      expect(requests.count).toBe(1);

      await advance(1_000);
      expect(await screen.findByText("1m 6s since start")).toBeInTheDocument();

      // No second poll before the 5 s mark, and one right at it.
      await advance(3_900);
      expect(requests.count).toBe(1);
      await advance(100);
      await waitFor(() => {
        expect(requests.count).toBe(2);
      });
    });

    it("counts a pending job with a start time (a running Slurm job) from its start", async () => {
      serveTasks([task("pending", { start_time: "2026-11-25T10:01:30Z" })]);
      serveLogs("started\n");

      renderView();
      await advance(0);

      expect(await screen.findByText("30s since start")).toBeInTheDocument();
    });

    it("gives a completed job's workspace view the whole page body and stops polling", async () => {
      const requests = serveTasks([
        task("completed", {
          start_time: "2026-11-25T10:00:10Z",
          completed_time: "2026-11-25T10:01:20Z",
        }),
      ]);
      serveLogs("done\n");

      renderView();
      await advance(0);

      expect(
        await screen.findByRole("region", { name: "Fake results" }),
      ).toHaveTextContent("Results for 123");
      // The view has its own header and Logs (`JobWorkspaceShell`): the page adds neither.
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
      expect(screen.queryByRole("region", { name: "Job logs" })).toBeNull();
      expect(screen.queryByText(activeNote)).toBeNull();

      await advance(6_000);
      expect(requests.count).toBe(1);
    });

    it("shows a completed job's flow view between the job's header and its logs", async () => {
      serveTasks([
        task("completed", {
          app: "FlowApp",
          start_time: "2026-11-25T10:01:00Z",
          completed_time: "2026-11-25T10:02:10Z",
        }),
      ]);
      serveLogs("done\n");

      renderView();
      await advance(0);

      const header = (
        await screen.findByRole("heading", { level: 1 })
      ).closest("header");
      if (!header) throw new Error("No job header");
      const view = screen.getByRole("region", { name: "Fake results" });
      const logs = screen.getByRole("region", { name: "Job logs" });
      expect(header).toHaveTextContent("Job status: Completed");
      // Each of the job's facts, its three times minutes apart (the page writes times to the minute); a finished job's last fact is its Run time.
      expect(headerFact("Output name")).toHaveTextContent(/^blast1$/);
      expect(headerFact("Submitted")).toHaveTextContent(
        formatTime("2026-11-25T10:00:00Z"),
      );
      expect(headerFact("Started")).toHaveTextContent(
        formatTime("2026-11-25T10:01:00Z"),
      );
      expect(headerFact("Finished")).toHaveTextContent(
        formatTime("2026-11-25T10:02:10Z"),
      );
      expect(headerFact("Run time")).toHaveTextContent(/^1m 10s$/);
      expect(
        header.compareDocumentPosition(view) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        view.compareDocumentPosition(logs) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("keeps a log section the reader opened open when a running job completes into a flow view", async () => {
      serveTasks([
        task("running", { app: "FlowApp", start_time: "2026-11-25T10:00:00Z" }),
        task("completed", {
          app: "FlowApp",
          start_time: "2026-11-25T10:00:00Z",
          completed_time: "2026-11-25T10:02:04Z",
        }),
      ]);
      serveLogs("running\n", "a warning\n");

      renderView();
      await advance(0);
      const toggle = await screen.findByRole("button", { name: "Error output" });
      await act(async () => {
        toggle.click();
        await settleBackgroundWork();
      });
      expect(toggle).toHaveAttribute("aria-expanded", "true");

      await advance(5_000);
      expect(
        await screen.findByRole("region", { name: "Fake results" }),
      ).toBeInTheDocument();
      // The same section, still open: the outcome changed beside it without remounting it.
      expect(screen.getByRole("button", { name: "Error output" })).toBe(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
    });

    it("swaps the running page for the workspace view when the job completes, and announces the completion", async () => {
      serveTasks([
        task("running", { start_time: "2026-11-25T10:00:00Z" }),
        task("completed", {
          start_time: "2026-11-25T10:00:00Z",
          completed_time: "2026-11-25T10:02:04Z",
        }),
      ]);
      serveLogs("running\n");

      renderView();
      await advance(0);
      expect(await screen.findByText(activeNote)).toBeInTheDocument();
      expect(frame()).toHaveAttribute("data-layout", "flow");
      expect(screen.getByRole("banner")).toHaveTextContent(
        "Job status: Running",
      );
      const statusRegion = jobStatusRegion();
      // The status the page opened on is not announced.
      expect(statusRegion).toBeEmptyDOMElement();

      await advance(5_000);
      expect(
        await screen.findByRole("region", { name: "Fake results" }),
      ).toBeInTheDocument();
      expect(frame()).toHaveAttribute("data-layout", "workspace");
      expect(screen.queryByText(activeNote)).toBeNull();
      // The header was replaced, but the live region outside the frame was not: it says the new status.
      expect(jobStatusRegion()).toBe(statusRegion);
      expect(statusRegion).toHaveTextContent(/^Job status: Completed$/);
      expect(statusRegion).toHaveAttribute("role", "status");
      expect(frame()).not.toContainElement(statusRegion);
      expect(jobStatusRegions()).toEqual([statusRegion]);
    });
  });

  describe("the job status live region", () => {
    it("is the page's only live region for the status, in every state, outside the frame", async () => {
      serveTasks([task("running", { start_time: "2026-11-25T10:00:00Z" })]);
      serveLogs();

      renderView();
      const atLoad = jobStatusRegion();
      expect(jobStatusRegions()).toEqual([atLoad]);

      await screen.findByRole("heading", { level: 1, name: /job 123$/ });
      // The same region from the loading state on; the header's badge is not a live region.
      expect(jobStatusRegion()).toBe(atLoad);
      expect(jobStatusRegions()).toEqual([atLoad]);
      expect(atLoad).toHaveClass("sr-only");
      expect(frame()).not.toContainElement(atLoad);
    });
  });

  describe("layout", () => {
    it.each([
      ["a running job", task("running", { start_time: "2026-11-25T10:00:00Z" })],
      ["a failed job", task("failed")],
      ["a cancelled job", task("cancelled")],
      ["a job with an unknown status", task("teleported")],
      ["a completed job whose view keeps the flow layout", task("completed", { app: "FlowApp" })],
      ["a completed job with no result view", task("completed", { app: "GenomeAssembly" })],
    ])("flows %s", async (_name, answer) => {
      serveTasks([answer]);
      serveLogs();

      renderView();
      await screen.findByRole("heading", { level: 1, name: /job 123$/ });

      expect(frame()).toHaveAttribute("data-layout", "flow");
    });

    it("flows while the job loads and when it cannot be loaded", async () => {
      serveTasks([
        HttpResponse.json({ error: "Job 123 was not found" }, { status: 404 }),
      ]);

      renderView();
      expect(frame()).toHaveAttribute("data-layout", "flow");

      await screen.findByRole("alert");
      expect(frame()).toHaveAttribute("data-layout", "flow");
    });

    it("makes the workspace frame a definite-height flex column with no padding, holding only the view", async () => {
      serveTasks([task("completed")]);
      serveLogs();

      renderView();
      const view = await screen.findByRole("region", { name: "Fake results" });

      expect(frame()).toHaveClass("flex", "min-h-0", "w-full", "flex-1", "flex-col");
      // The view (a `JobWorkspaceShell`) supplies the top gap and the gutters itself.
      expect(frame().className).not.toMatch(/(?:^|\s)(?:p|px|py|pt|pr|pb|pl|gap)-/);
      expect([...frame().children]).toEqual([view]);
    });

    it("keeps the flow frame's own padding, with the header, the outcome and the logs straight in it", async () => {
      serveTasks([task("running", { start_time: "2026-11-25T10:00:00Z" })]);
      serveLogs();

      renderView();
      await screen.findByRole("heading", { level: 1, name: /job 123$/ });

      expect(frame()).toHaveClass("flex", "w-full", "flex-col", "gap-4", "p-4");
      const header = screen.getByRole("heading", { level: 1 }).closest("header");
      expect(header?.parentElement).toBe(frame());
      expect(frame().firstElementChild).toBe(header);
      expect(frame().lastElementChild).toBe(
        screen.getByRole("region", { name: "Job logs" }),
      );
    });

    it("puts a status refresh failure above a workspace view, in a box with the shell's gutters, without remounting the view", async () => {
      const { queryClient } = createQueryClientHarness();
      // The refresh-failure alert needs a completed job whose refetch fails (as a refocus can).
      serveTasks([
        task("completed"),
        HttpResponse.json({ error: "The job service did not respond" }, { status: 502 }),
      ]);
      serveLogs();

      render(
        <QueryClientProvider client={queryClient}>
          <JobLiveView jobId="123" />
        </QueryClientProvider>,
      );
      const view = await screen.findByRole("region", { name: "Fake results" });
      await act(async () => {
        await queryClient.refetchQueries({ queryKey: ["job-detail", "123"] });
      });
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not refresh the job status");
      expect(alert).toHaveTextContent("The job service did not respond");

      const box = alert.parentElement;
      expect(box?.parentElement).toBe(frame());
      expect(box).toHaveClass("shrink-0", "px-2", "pt-4", "sm:px-3", "lg:px-4");
      expect(
        alert.compareDocumentPosition(view) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // The view is the Frame's own child (its height comes from the Frame's flex column), the same element as before.
      expect(view.parentElement).toBe(frame());
      expect(screen.getByRole("region", { name: "Fake results" })).toBe(view);
    });
  });

  it("links a completed job with no result view to its results folder", async () => {
    const completed = task("completed", {
      app: "GenomeAssembly2",
      parameters: { output_path: "/user@bvbrc/home", output_file: "asm1" },
    });
    serveTasks([completed]);
    serveLogs();

    renderView();

    const link = await screen.findByRole("link", { name: "Open results folder" });
    expect(link).toHaveAttribute("href", getJobResultHref(completed));
    expect(
      screen.getByRole("heading", { level: 1, name: "Genome Assembly job 123" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains a completed job that recorded no output folder", async () => {
    serveTasks([task("completed", { app: "GenomeAssembly2", parameters: {} })]);
    serveLogs();

    renderView();

    expect(
      await screen.findByText("This job recorded no output folder."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open results folder" })).toBeNull();
  });

  it("names a failed job's status in a destructive alert, with the stderr tail in a region below it", async () => {
    const failed = task("failed");
    serveTasks([failed]);
    serveLogs(
      "params dump\n",
      "Running blastp\nTraceback (most recent call last):\nValueError: bad input\n",
    );

    renderView();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Job failed")).toBeInTheDocument();
    expect(alert).toHaveTextContent("The job ended with status “failed”.");
    expect(
      within(alert).getByRole("link", { name: "Open results folder" }),
    ).toHaveAttribute("href", getJobResultHref(failed));

    // The traceback sits outside the alert, so a screen reader does not read it aloud when the alert mounts.
    const stderrRegion = await findCodeMirrorText(excerptName);
    expect(codeMirrorText(stderrRegion)).toMatch(/ValueError: bad input/);
    expect(alert).not.toContainElement(stderrRegion);
    expect(alert).not.toHaveTextContent(/ValueError/);
    expect(stderrRegion).toHaveAttribute("aria-live", "off");
    // The editor's text box is what Tab reaches, so a keyboard can scroll the excerpt.
    expect(
      within(stderrRegion).getByRole("textbox", { name: excerptName }),
    ).toHaveAttribute("tabindex", "0");
    // Right below the alert.
    expect(alert.nextElementSibling).toContainElement(stderrRegion);
    // The header names the status; the live region, which only says a change, stays quiet for the status it opened on.
    expect(screen.getByRole("banner")).toHaveTextContent("Job status: Failed");
    expect(jobStatusRegion()).toBeEmptyDOMElement();
  });

  it("names a failed job's excerpt apart from the logs' error output, so the two regions can both be open", async () => {
    serveTasks([task("failed")]);
    serveLogs("", "Running blastp\nFATAL: database not found\n");

    renderView();

    const excerpt = await findCodeMirrorText(excerptName);
    await userEvent.click(screen.getByRole("button", { name: "Error output" }));
    const log = await findCodeMirrorText("Error output log");

    expect(log).not.toBe(excerpt);
    const names = screen
      .getAllByRole("region", { name: /error output/i })
      .map((region) => region.getAttribute("aria-label"));
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
  });

  it("shows why a failed job's error output could not load, with a Retry, beside the failure alert", async () => {
    serveTasks([task("failed")]);
    server.use(
      http.get(stdoutUrl, () => text("")),
      http.get(stderrUrl, () =>
        HttpResponse.json({ error: "Workspace did not respond" }, { status: 504 }),
      ),
    );

    renderView();

    const failure = (await screen.findAllByRole("alert")).find((element) =>
      element.textContent.includes("Job failed"),
    );
    if (!failure) throw new Error("No failure alert");
    // The section right below the failure alert holds its own destructive alert with the real error and a Retry.
    const below = failure.nextElementSibling as HTMLElement;
    const loadAlert = await within(below).findByRole("alert");
    expect(failure).not.toContainElement(loadAlert);
    expect(loadAlert).toHaveTextContent("Could not load the error output");
    expect(loadAlert).toHaveTextContent("Workspace did not respond");

    // A retry that reads an empty error output says so, rather than showing an empty excerpt.
    server.use(http.get(stderrUrl, () => text("")));
    await userEvent.click(within(loadAlert).getByRole("button", { name: "Retry" }));
    expect(
      await within(below).findByText("The job wrote no error output."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: excerptName })).toBeNull();
  });

  it("refreshes a stderr cached while the job ran when the page opens on the failed job", async () => {
    const { queryClient } = createQueryClientHarness();
    queryClient.setQueryData(
      ["job-output", "123", "stderr"],
      "Running blastp\n",
    );
    serveTasks([task("failed")]);
    serveLogs("", "Running blastp\nFATAL: database not found\n");

    render(
      <QueryClientProvider client={queryClient}>
        <JobLiveView jobId="123" />
      </QueryClientProvider>,
    );

    // The excerpt opens on the cached text and takes the refetched one in place.
    const region = await findCodeMirrorText(excerptName);
    await waitFor(() => {
      expect(codeMirrorText(region)).toMatch(/FATAL: database not found/);
    });
  });

  it("reads a failed job's error output once when the page opens on it", async () => {
    serveTasks([task("failed")]);
    const requests = { stdout: 0, stderr: 0 };
    server.use(
      http.get(stdoutUrl, () => {
        requests.stdout += 1;
        return text("");
      }),
      http.get(stderrUrl, () => {
        requests.stderr += 1;
        return text("Running blastp\nFATAL: database not found\n");
      }),
    );

    renderView();

    await findCodeMirrorText(excerptName);
    await settleBackgroundWork();
    expect(requests).toEqual({ stdout: 0, stderr: 1 });
  });

  it("condenses an errored job's error output to its last 20 lines, numbered from where they start in the whole output", async () => {
    const lines = Array.from({ length: 200 }, (_, i) => `stderr line ${String(i)}`);
    // `error` is a failed status as `failed` is: it gets the alert and the excerpt.
    serveTasks([task("error")]);
    serveLogs("", lines.join("\n"));

    renderView();

    expect(
      within(await screen.findByRole("alert")).getByText("Job failed"),
    ).toBeInTheDocument();
    const region = await findCodeMirrorText(excerptName);
    expect(codeMirrorText(region)).toBe(lines.slice(180).join("\n"));
    // The last 20 of 200 lines: lines 181 to 200 of the output.
    expect(codeMirrorLineNumbers(region)).toEqual(
      Array.from({ length: 20 }, (_, i) => String(181 + i)),
    );
  });

  it.each([
    ["cancelled", "/workspace/user@bvbrc/home/blast1"],
    ["suspended", "/workspace/user@bvbrc/home/blast1"],
    // A deleted job's folder is gone.
    ["deleted", null],
  ])(
    "describes a %s job calmly with its real status, not as an error",
    async (status, folderHref) => {
      serveTasks([task(status)]);
      serveLogs();

      renderView();

      expect(
        await screen.findByText(`This job ended with status “${status}”.`),
      ).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      // What a stopped job wrote before it stopped is still in its folder.
      const link = screen.queryByRole("link", { name: "Open results folder" });
      if (folderHref === null) expect(link).toBeNull();
      else expect(link).toHaveAttribute("href", folderHref);
    },
  );

  it("shows a status poll failure with a Retry and keeps the last known status", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const message = "The BV-BRC job service did not respond";
      serveTasks([
        task("running", { start_time: "2026-11-25T10:00:00Z" }),
        HttpResponse.json({ error: message, code: "upstream_timeout" }, { status: 504 }),
      ]);
      serveLogs("running\n");

      renderView();
      await advance(0);
      await advance(5_000);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(message);
      expect(alert).toHaveTextContent(
        "The page shows the last status it received.",
      );
      // Between the header and the outcome, straight in the flow frame.
      expect(alert.parentElement).toBe(frame());
      expect(alert.previousElementSibling).toBe(
        screen.getByRole("heading", { level: 1 }).closest("header"),
      );
      expect(screen.getByText("Running")).toBeInTheDocument();

      let releaseRetry: () => void = () => undefined;
      server.use(
        http.get(jobUrl, async () => {
          await new Promise<void>((resolve) => {
            releaseRetry = resolve;
          });
          return HttpResponse.json(
            task("running", { start_time: "2026-11-25T10:00:00Z" }),
          );
        }),
      );
      await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(
        await within(alert).findByRole("button", { name: "Retrying…" }),
      ).toBeDisabled();
      expect(alert).toHaveTextContent(message);
      expect(screen.getByText("Running")).toBeInTheDocument();

      await act(async () => {
        releaseRetry();
        await settleBackgroundWork();
      });

      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByText("Running")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows why the job could not be loaded and retries it", async () => {
    const message = "The BV-BRC job service is down for maintenance.";
    serveTasks([
      HttpResponse.json({ error: message, code: "upstream_unavailable" }, { status: 503 }),
    ]);

    renderView();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);

    serveTasks([task("completed", { app: "GenomeAssembly2" })]);
    serveLogs();
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("link", { name: "Open results folder" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the API's not-found message for an unknown job", async () => {
    serveTasks([
      HttpResponse.json(
        { error: "Job 123 was not found", code: "not_found" },
        { status: 404 },
      ),
    ]);

    renderView();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Job not found")).toBeInTheDocument();
    expect(alert).toHaveTextContent("Job 123 was not found");
    expect(
      within(alert).getByRole("link", { name: "Back to jobs" }),
    ).toHaveAttribute("href", "/jobs");
  });
});
