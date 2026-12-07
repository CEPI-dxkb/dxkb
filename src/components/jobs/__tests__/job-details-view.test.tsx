import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { formatTime } from "@/lib/jobs/formatting";
import { downloadBlob } from "@/lib/utils";
import {
  codeMirrorText,
  codeMirrorView,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import type { JobListItem } from "@/types/workspace";
import { JobDetailsView } from "../job-details-view";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  downloadBlob: vi.fn(),
}));

const outputPath = "/chrescobar@bvbrc/home/Services/Genomics/BLAST";
const featureGroup = "/chrescobar@bvbrc/home/Feature Groups/TetM Haemophilus";

/** A real BLAST job as the job service answers it: no owner, and the scheduler's `_preflight` among its parameters. */
function task(overrides: Partial<JobListItem> = {}): JobListItem {
  return {
    id: "123",
    app: "Homology",
    status: "completed",
    submit_time: "2026-11-30T22:56:05Z",
    start_time: "2026-11-30T22:56:20Z",
    completed_time: "2026-11-30T23:03:53Z",
    owner: "",
    elapsed_time: 453,
    output_path: outputPath,
    output_file: "blastp_TetM_test6",
    parameters: {
      output_file: "blastp_TetM_test6",
      db_precomputed_database: "bacteria-archaea",
      _preflight: {
        runtime: 7200,
        policy_data: { constraint: "sim" },
        storage: 0,
        memory: "32G",
        cpu: 8,
        is_control_task: 0,
      },
      blast_program: "blastp",
      blast_evalue_cutoff: 0.0001,
      output_path: outputPath,
      blast_max_hits: 10,
      input_feature_group: featureGroup,
    },
    ...overrides,
  };
}

/** A card of the facts pane, by its title (each is a `section` named by its heading). */
function factCard(title: string): HTMLElement {
  return within(
    screen.getByRole("complementary", { name: "About this job" }),
  ).getByRole("region", { name: title });
}

function queryFactCard(title: string): HTMLElement | null {
  return within(
    screen.getByRole("complementary", { name: "About this job" }),
  ).queryByRole("region", { name: title });
}

/** The value (`dd`) of the term (`dt`) whose text is `label`, inside `scope`. */
function termValue(scope: HTMLElement, label: string): HTMLElement {
  const term = within(scope)
    .getAllByRole("term")
    .find((element) => element.textContent === label);
  const value = term?.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No ${label} term`);
  return value;
}

function readablePanel(): HTMLElement {
  return screen.getByRole("tabpanel", { name: "Readable" });
}

function schedulerButton(): HTMLElement {
  return screen.getByRole("button", { name: /^Scheduler settings/ });
}

/** The task with fields beyond `JobListItem`'s, as the job service attaches them. */
function taskWith(extras: Record<string, unknown>): JobListItem {
  return Object.assign(task(), extras);
}

function otherFieldsButton(): HTMLElement {
  return screen.getByRole("button", { name: /^Other fields/ });
}

/** What the real task carries beyond the fields the page knows. */
const realExtras = {
  hostname: "node-17",
  parent_id: "0",
  req_policy_data: { constraint: "sim", partition: "gpu" },
  req_is_control_task: 0,
  last_checked_time: "2026-11-30T23:05:00Z",
};

/** The panel a disclosure button controls. */
function panelOf(button: HTMLElement): HTMLElement {
  const panel = document.getElementById(
    button.getAttribute("aria-controls") ?? "",
  );
  if (!panel) throw new Error("No disclosure panel");
  return panel;
}

beforeEach(() => {
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.mocked(downloadBlob).mockClear();
});

describe("JobDetailsView", () => {
  describe("the facts pane", () => {
    it("shows the Job, Timeline, Resources requested and Output folder cards in order", () => {
      render(<JobDetailsView task={task()} />);

      const pane = screen.getByRole("complementary", { name: "About this job" });
      expect(
        within(pane)
          .getAllByRole("heading", { level: 3 })
          .map((heading) => heading.textContent),
      ).toEqual(["Job", "Timeline", "Resources requested", "Output folder"]);
    });

    it("names the service, and the owner from the output path when the task has none", () => {
      render(<JobDetailsView task={task()} />);

      const job = factCard("Job");
      expect(termValue(job, "Service")).toHaveTextContent("BLAST");
      expect(termValue(job, "Owner")).toHaveTextContent("chrescobar@bvbrc");
    });

    it("prefers the task's own owner", () => {
      render(<JobDetailsView task={task({ owner: "someone@bvbrc" })} />);

      expect(termValue(factCard("Job"), "Owner")).toHaveTextContent(
        "someone@bvbrc",
      );
    });

    it("leaves the Owner row out when neither the task nor an output path names one", () => {
      render(
        <JobDetailsView
          task={task({
            output_path: undefined,
            output_file: undefined,
            parameters: { blast_program: "blastp" },
          })}
        />,
      );

      const job = factCard("Job");
      expect(within(job).queryByText("Owner")).toBeNull();
      expect(termValue(job, "Service")).toHaveTextContent("BLAST");
      expect(queryFactCard("Output folder")).toBeNull();
    });

    it("names the service from its app id, not the app spec's label, and shows the spec's description", () => {
      render(
        <JobDetailsView
          task={task({
            app_spec: {
              id: "Homology",
              script: "App-Homology",
              label: "Perform homology searches",
              description: "Searches sequences.",
            },
          })}
        />,
      );

      const job = factCard("Job");
      expect(termValue(job, "Service")).toHaveTextContent(/^BLAST$/);
      expect(job).not.toHaveTextContent("Perform homology searches");
      expect(job).toHaveTextContent("Searches sequences.");
    });

    it("draws the timeline: submitted, waited, started, ran, finished", () => {
      render(<JobDetailsView task={task()} />);

      const steps = within(factCard("Timeline")).getAllByRole("listitem");
      expect(steps.map((step) => step.textContent)).toEqual([
        `Submitted${formatTime("2026-11-30T22:56:05Z")}`,
        "Waited15s",
        `Started${formatTime("2026-11-30T22:56:20Z")}`,
        "Ran7m 33s",
        `Finished${formatTime("2026-11-30T23:03:53Z")}`,
      ]);
      // The rail's line runs down from every step but the last.
      const connector = ":scope > span[aria-hidden='true']";
      expect(steps.slice(0, -1).map((step) => step.querySelector(connector))).not.toContain(null);
      expect(steps.at(-1)?.querySelector(connector)).toBeNull();
      // A finished job ends on the success check.
      expect(steps.at(-1)?.querySelector("svg")).toHaveClass("lucide-circle-check", "text-success");
    });

    it("says Failed for a failed job, and leaves out the steps a job did not reach", () => {
      const { unmount } = render(
        <JobDetailsView task={task({ status: "failed" })} />,
      );
      const failedStep = within(factCard("Timeline")).getAllByRole("listitem").at(-1);
      expect(failedStep).toHaveTextContent(/^Failed/);
      expect(failedStep?.querySelector("svg")).toHaveClass("lucide-circle-x", "text-destructive");
      unmount();

      render(
        <JobDetailsView
          task={task({ start_time: undefined, completed_time: undefined })}
        />,
      );
      const steps = within(factCard("Timeline")).getAllByRole("listitem");
      expect(steps.map((step) => step.textContent)).toEqual([
        `Submitted${formatTime("2026-11-30T22:56:05Z")}`,
      ]);
    });

    it("has no Timeline card for a job with no times it can read", () => {
      render(
        <JobDetailsView
          task={task({ submit_time: "", start_time: "x", completed_time: undefined })}
        />,
      );

      expect(queryFactCard("Timeline")).toBeNull();
    });

    it("shows the requested CPU cores, memory and time limit as tiles, and the run against the limit", () => {
      render(<JobDetailsView task={task()} />);

      const resources = factCard("Resources requested");
      expect(termValue(resources, "CPU cores")).toHaveTextContent("8");
      expect(termValue(resources, "Memory")).toHaveTextContent("32 GB");
      expect(termValue(resources, "Time limit")).toHaveTextContent("2h");
      expect(resources).toHaveTextContent("Ran 7m 33s of its 2h limit");
      // 453 of 7200 seconds: 6.3% of the bar.
      expect(
        within(resources).getByTestId("run-time-bar").style.getPropertyValue("--used"),
      ).toBe("6.3%");
      // The scheduler's other options live in the Parameters' Scheduler settings, not here.
      expect(resources).not.toHaveTextContent("Constraint");
    });

    it("draws the tiles without the bar when the job has a limit but no run time", () => {
      render(
        <JobDetailsView
          task={task({ completed_time: undefined, elapsed_time: undefined })}
        />,
      );

      const resources = factCard("Resources requested");
      expect(termValue(resources, "Time limit")).toHaveTextContent("2h");
      expect(within(resources).queryByTestId("run-time-bar")).toBeNull();
    });

    it("fills the bar, no further, for a job that ran past its limit", () => {
      // 3h against a 2h limit.
      render(
        <JobDetailsView task={task({ completed_time: "2026-12-01T01:56:20Z" })} />,
      );

      const resources = factCard("Resources requested");
      expect(resources).toHaveTextContent("Ran 3h of its 2h limit");
      expect(
        within(resources).getByTestId("run-time-bar").style.getPropertyValue("--used"),
      ).toBe("100%");
    });

    it("has no Resources card for a job that asked the scheduler for nothing", () => {
      const { _preflight: _omitted, ...rest } = task().parameters;
      render(<JobDetailsView task={task({ parameters: rest })} />);

      expect(queryFactCard("Resources requested")).toBeNull();
      expect(
        screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
      ).not.toContain("Resources requested");
    });

    it("shows the output folder, wrapping after its slashes, with Open folder and Copy path", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={task()} />);

      const output = factCard("Output folder");
      const folder = `${outputPath}/blastp_TetM_test6`;
      expect(output).toHaveTextContent(folder);
      // A break opportunity after every slash but the last segment's.
      expect(output.querySelectorAll("wbr")).toHaveLength(
        folder.split("/").length - 1,
      );
      expect(within(output).getByRole("link", { name: "Open folder" })).toHaveAttribute(
        "href",
        "/workspace/chrescobar@bvbrc/home/Services/Genomics/BLAST/blastp_TetM_test6",
      );

      await user.click(within(output).getByRole("button", { name: "Copy path" }));
      expect(await navigator.clipboard.readText()).toBe(folder);
      expect(toast.success).toHaveBeenCalledWith(
        "Output folder copied to clipboard",
      );
    });

    it("shows no fact label at all for a job that names no service, owner, request or folder", () => {
      render(
        <JobDetailsView
          task={task({
            app: "",
            owner: "",
            output_path: undefined,
            output_file: undefined,
            parameters: {},
          })}
        />,
      );

      const pane = screen.getByRole("complementary", { name: "About this job" });
      // No row with an empty value: no row at all.
      expect(within(pane).queryAllByRole("term")).toHaveLength(0);
      expect(queryFactCard("Job")).toBeNull();
      expect(queryFactCard("Resources requested")).toBeNull();
      expect(queryFactCard("Output folder")).toBeNull();
      expect(factCard("Timeline")).toBeInTheDocument();
    });
  });

  describe("the parameters pane", () => {
    it("opens on Readable: single values under Settings, with humanized labels and workspace paths as links", () => {
      render(<JobDetailsView task={task()} />);

      expect(screen.getByRole("tab", { name: "Readable" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      const readable = readablePanel();
      expect(
        within(readable).getByRole("heading", { level: 3, name: "Settings" }),
      ).toBeInTheDocument();
      expect(termValue(readable, "BLAST program")).toHaveTextContent("blastp");
      expect(termValue(readable, "BLAST E-value cutoff")).toHaveTextContent(
        "0.0001",
      );
      expect(termValue(readable, "BLAST max hits")).toHaveTextContent("10");
      expect(
        within(termValue(readable, "Input feature group")).getByRole("link"),
      ).toHaveAttribute(
        "href",
        "/workspace/chrescobar@bvbrc/home/Feature%20Groups/TetM%20Haemophilus",
      );
      expect(
        within(termValue(readable, "Output path")).getByRole("link", {
          name: outputPath,
        }),
      ).toBeInTheDocument();
    });

    it("leaves _preflight out of the Settings and puts its rows behind a collapsed Scheduler settings disclosure", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={task()} />);

      const readable = readablePanel();
      expect(within(readable).queryByText("Preflight")).toBeNull();
      expect(within(readable).queryByText("Policy data")).toBeNull();

      const toggle = schedulerButton();
      expect(toggle).toHaveAccessibleName("Scheduler settings (6)");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveTextContent(/Show$/);
      const panelId = toggle.getAttribute("aria-controls") ?? "";
      const panel = document.getElementById(panelId);
      if (!panel) throw new Error("No scheduler panel");
      expect(panel).not.toBeVisible();

      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(toggle).toHaveTextContent(/Hide$/);
      expect(panel).toBeVisible();
      expect(
        within(panel)
          .getAllByRole("term")
          .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
      ).toEqual([
        ["Time limit", "2h"],
        ["Memory", "32 GB"],
        ["CPUs", "8"],
        ["Storage", "None"],
        ["Constraint", "sim"],
        ["Control task", "No"],
      ]);

      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(panel).not.toBeVisible();
    });

    it("has no Scheduler settings for a job without _preflight", () => {
      const { _preflight: _omitted, ...rest } = task().parameters;
      render(<JobDetailsView task={task({ parameters: rest })} />);

      expect(
        screen.queryByRole("button", { name: /^Scheduler settings/ }),
      ).toBeNull();
    });

    it("shows only the Scheduler settings for a job submitted with nothing else", () => {
      render(
        <JobDetailsView
          task={task({ parameters: { _preflight: { cpu: 2 } } })}
        />,
      );

      expect(schedulerButton()).toHaveAccessibleName("Scheduler settings (1)");
      expect(
        within(readablePanel()).queryByRole("heading", { name: "Settings" }),
      ).toBeNull();
    });

    it("lists lists and objects under their own group, nested values behind a guide line", () => {
      render(
        <JobDetailsView
          task={task({
            parameters: {
              note: "",
              nothing: null,
              ids: ["a", "b"],
              none: [],
              nested: { genome_id: "1.1", inner: { depth: 2 } },
              libs: [{ read1: "r1.fastq" }],
              holder: { list: [], obj: {} },
              deep: { a: { b: { c: { d: { e: 1 } } } } },
            },
          })}
        />,
      );

      const readable = readablePanel();
      expect(
        within(readable).getByRole("heading", {
          level: 3,
          name: "Lists and groups",
        }),
      ).toBeInTheDocument();
      // Empty values say so rather than showing nothing.
      expect(termValue(readable, "Note")).toHaveTextContent("empty");
      expect(termValue(readable, "Nothing")).toHaveTextContent("not set");
      expect(termValue(readable, "None")).toHaveTextContent("empty list");
      expect(
        within(termValue(readable, "IDs"))
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["1.a", "2.b"]);
      const nested = termValue(readable, "Nested");
      expect(nested).toHaveTextContent("Genome ID1.1");
      expect(within(nested).getByTestId("nested-guide")).toHaveTextContent(
        "Depth2",
      );
      expect(termValue(readable, "Libs")).toHaveTextContent("Item 1Read 1r1.fastq");
      // A nested empty list or object sits beside its key and says so, with no guide line under it.
      const holder = termValue(readable, "Holder");
      expect(holder).toHaveTextContent(/^Listempty listObjempty$/);
      expect(within(holder).queryAllByTestId("nested-guide")).toHaveLength(0);
      // Four levels hang behind guide lines; the fifth is one line of JSON.
      const deep = termValue(readable, "Deep");
      expect(within(deep).getAllByTestId("nested-guide")).toHaveLength(4);
      expect(deep).toHaveTextContent(/^ABCD\{"e":1\}$/);
    });

    it("lists many parameters, a long value whole", () => {
      const long = "x".repeat(200);
      const parameters = Object.fromEntries(
        Array.from({ length: 30 }, (_, index) => [`param_${String(index)}`, index]),
      );
      render(
        <JobDetailsView task={task({ parameters: { ...parameters, long } })} />,
      );

      const readable = readablePanel();
      expect(within(readable).getAllByRole("term")).toHaveLength(31);
      expect(termValue(readable, "Long")).toHaveTextContent(long);
    });

    it("says a job had no parameters, with nothing to copy or download", () => {
      render(<JobDetailsView task={task({ parameters: {} })} />);

      expect(readablePanel()).toHaveTextContent(
        "This job was submitted without parameters.",
      );
      expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
    });

    it("switches to JSON, which keeps _preflight, with Wrap lines on that tab only", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={task()} />);
      expect(screen.queryByRole("switch", { name: "Wrap lines" })).toBeNull();

      await user.click(screen.getByRole("tab", { name: "JSON" }));

      const region = await findCodeMirrorText("Parameters JSON");
      expect(codeMirrorText(region)).toBe(
        JSON.stringify(task().parameters, null, 2),
      );
      expect(codeMirrorText(region)).toContain('"_preflight"');
      const wrapSwitch = screen.getByRole("switch", { name: "Wrap lines" });
      expect(wrapSwitch).toBeChecked();
      expect(codeMirrorView(region).contentDOM).toHaveClass("cm-lineWrapping");

      await user.click(wrapSwitch);
      expect(wrapSwitch).not.toBeChecked();
      await vi.waitFor(() => {
        expect(codeMirrorView(region).contentDOM).not.toHaveClass("cm-lineWrapping");
      });
      expect(screen.queryByRole("tabpanel", { name: "Readable" })).toBeNull();

      await user.click(screen.getByRole("tab", { name: "Readable" }));
      expect(schedulerButton()).toBeInTheDocument();
    });

    it("copies the parameters as JSON", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={task()} />);

      await user.click(screen.getByRole("button", { name: "Copy" }));

      expect(await navigator.clipboard.readText()).toBe(
        JSON.stringify(task().parameters, null, 2),
      );
      expect(toast.success).toHaveBeenCalledWith(
        "Parameters copied to clipboard",
      );
    });

    it("says so when the clipboard refuses the copy", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
        new Error("denied"),
      );
      render(<JobDetailsView task={task()} />);

      await user.click(screen.getByRole("button", { name: "Copy" }));

      await vi.waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "Could not copy to the clipboard: denied",
        );
      });
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("downloads the parameters as job-<id>-parameters.json", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={task()} />);

      await user.click(screen.getByRole("button", { name: "Download" }));

      expect(downloadBlob).toHaveBeenCalledTimes(1);
      const [blob, filename] = vi.mocked(downloadBlob).mock.calls[0];
      expect(filename).toBe("job-123-parameters.json");
      expect(blob.type).toBe("application/json");
      expect(await blob.text()).toBe(JSON.stringify(task().parameters, null, 2));
    });
  });

  describe("other fields", () => {
    it("has no Other fields section for a task with nothing beyond the fields the page shows", () => {
      render(<JobDetailsView task={task()} />);

      expect(
        screen.queryByRole("button", { name: /^Other fields/ }),
      ).toBeNull();
    });

    it("has none when the extra fields are all empty", () => {
      render(
        <JobDetailsView
          task={taskWith({ hostname: "", pid: null, tags: [], limits: {} })}
        />,
      );

      expect(
        screen.queryByRole("button", { name: /^Other fields/ }),
      ).toBeNull();
    });

    it("counts the extra fields behind a collapsed disclosure after the Scheduler settings", () => {
      render(<JobDetailsView task={taskWith(realExtras)} />);

      const toggle = otherFieldsButton();
      expect(toggle).toHaveAccessibleName("Other fields (5)");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(panelOf(toggle)).not.toBeVisible();
      expect(
        screen
          .getAllByRole("button", { name: /^(Scheduler settings|Other fields)/ })
          .map((button) => button.textContent.replace(/(Show|Hide)$/, "")),
      ).toEqual(["Scheduler settings (6)", "Other fields (5)"]);
      // Collapsed, so its rows are in the page but not shown.
      expect(within(readablePanel()).getByText("Hostname")).not.toBeVisible();
    });

    it("opens to one row per field in plain words, a nested object under its guide line", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={taskWith(realExtras)} />);

      await user.click(otherFieldsButton());

      const panel = panelOf(otherFieldsButton());
      expect(otherFieldsButton()).toHaveAttribute("aria-expanded", "true");
      expect(panel).toBeVisible();
      expect(termValue(panel, "Hostname")).toHaveTextContent("node-17");
      expect(termValue(panel, "Parent ID")).toHaveTextContent("0");
      expect(termValue(panel, "Req is control task")).toHaveTextContent("0");
      const policy = termValue(panel, "Req policy data");
      expect(policy).toHaveTextContent("Constraintsim");
      expect(policy).toHaveTextContent("Partitiongpu");
      // The object's own fields hang inside the row rather than adding rows of their own.
      expect(
        within(panel)
          .getAllByRole("term")
          .map((term) => term.textContent),
      ).toEqual([
        "Hostname",
        "Parent ID",
        "Req policy data",
        "Req is control task",
        "Last checked time",
      ]);
    });

    it("writes a *_time field that holds a date as the page writes dates, and any other value as it is", async () => {
      const user = userEvent.setup();
      render(
        <JobDetailsView
          task={taskWith({
            last_checked_time: "2026-11-30T23:05:00Z",
            retry_time: "soon",
            hostname: "2026-11-30T23:05:00Z",
          })}
        />,
      );

      await user.click(otherFieldsButton());

      const panel = panelOf(otherFieldsButton());
      expect(termValue(panel, "Last checked time")).toHaveTextContent(
        formatTime("2026-11-30T23:05:00Z"),
      );
      expect(
        within(termValue(panel, "Last checked time")).getByTitle(
          "2026-11-30T23:05:00Z",
        ),
      ).toBeInTheDocument();
      expect(termValue(panel, "Retry time")).toHaveTextContent("soon");
      expect(termValue(panel, "Hostname")).toHaveTextContent(
        "2026-11-30T23:05:00Z",
      );
    });

    it("links a workspace path, and wraps a long value whole", async () => {
      const user = userEvent.setup();
      const long = "y".repeat(200);
      render(
        <JobDetailsView
          task={taskWith({ log_dir: outputPath, note: long })}
        />,
      );

      await user.click(otherFieldsButton());

      const panel = panelOf(otherFieldsButton());
      expect(
        within(termValue(panel, "Log dir")).getByRole("link", {
          name: outputPath,
        }),
      ).toHaveAttribute(
        "href",
        "/workspace/chrescobar@bvbrc/home/Services/Genomics/BLAST",
      );
      expect(termValue(panel, "Note")).toHaveTextContent(long);
    });

    it("keeps the two disclosures independent", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={taskWith(realExtras)} />);

      await user.click(otherFieldsButton());
      expect(otherFieldsButton()).toHaveAttribute("aria-expanded", "true");
      expect(schedulerButton()).toHaveAttribute("aria-expanded", "false");
      expect(panelOf(schedulerButton())).not.toBeVisible();

      await user.click(schedulerButton());
      expect(schedulerButton()).toHaveAttribute("aria-expanded", "true");
      expect(panelOf(schedulerButton())).toBeVisible();
      expect(panelOf(otherFieldsButton())).toBeVisible();

      await user.click(otherFieldsButton());
      expect(otherFieldsButton()).toHaveAttribute("aria-expanded", "false");
      expect(panelOf(otherFieldsButton())).not.toBeVisible();
      expect(schedulerButton()).toHaveAttribute("aria-expanded", "true");
      expect(panelOf(schedulerButton())).toBeVisible();
      expect(panelOf(schedulerButton())).not.toBe(
        panelOf(otherFieldsButton()),
      );
    });

    it("does not repeat a field the page shows elsewhere", async () => {
      const user = userEvent.setup();
      render(
        <JobDetailsView
          task={taskWith({ ...realExtras, req_cpu: 4, req_memory: "16G" })}
        />,
      );

      await user.click(otherFieldsButton());

      expect(
        within(panelOf(otherFieldsButton()))
          .getAllByRole("term")
          .map((term) => term.textContent),
      ).toEqual([
        "Hostname",
        "Parent ID",
        "Req policy data",
        "Req is control task",
        "Last checked time",
      ]);
      // The tiles read the task's own request over `_preflight`'s (8 cores, 32 GB).
      const resources = factCard("Resources requested");
      expect(termValue(resources, "CPU cores")).toHaveTextContent(/^4$/);
      expect(termValue(resources, "Memory")).toHaveTextContent(/^16 GB$/);
    });

    it("shows a req_* field the Resources tiles cannot read", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={taskWith({ req_cpu: 0 })} />);

      await user.click(otherFieldsButton());

      expect(termValue(panelOf(otherFieldsButton()), "Req CPU")).toHaveTextContent(
        "0",
      );
    });

    it("keeps the JSON tab, Copy and Download to the parameters alone", async () => {
      const user = userEvent.setup();
      render(<JobDetailsView task={taskWith(realExtras)} />);

      await user.click(screen.getByRole("tab", { name: "JSON" }));

      const region = await findCodeMirrorText("Parameters JSON");
      expect(codeMirrorText(region)).toBe(
        JSON.stringify(task().parameters, null, 2),
      );
      expect(codeMirrorText(region)).not.toContain("node-17");
      expect(screen.queryByRole("button", { name: /^Other fields/ })).toBeNull();

      await user.click(screen.getByRole("button", { name: "Download" }));
      const [blob] = vi.mocked(downloadBlob).mock.calls[0];
      expect(await blob.text()).toBe(JSON.stringify(task().parameters, null, 2));
    });

    it("shows the extra fields of a job submitted with no parameters, under the note", () => {
      render(
        <JobDetailsView
          task={Object.assign(task({ parameters: {} }), { hostname: "node-17" })}
        />,
      );

      expect(readablePanel()).toHaveTextContent(
        "This job was submitted without parameters.",
      );
      expect(otherFieldsButton()).toHaveAccessibleName("Other fields (1)");
      expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
    });
  });
});
