import { act, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import type { JobListItem } from "@/types/workspace";
import { JobDetailsPanel } from "../jobs-detail-panel";

vi.mock("next/link", () => ({
  default: ({
    prefetch,
    children,
    ...props
  }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  ),
}));

const job: JobListItem = {
  id: "9000001",
  app: "GenomeAssembly2",
  status: "failed",
  submit_time: "2026-10-19T09:55:00Z",
  owner: "test-user",
  parameters: {},
};

const stdoutUrl = `/api/services/app-service/jobs/${job.id}/stdout`;
const outageMessage =
  "Failed to fetch stdout for job 9000001: The BV-BRC job service did not respond: connection timed out after 10 s.";

function renderPanel() {
  return render(<JobDetailsPanel job={job} />, {
    wrapper: createQueryClientWrapper(),
  });
}

describe("JobDetailsPanel output sections", () => {
  it("reads stdout only once its section opens", async () => {
    const requests: string[] = [];
    server.use(
      http.get(stdoutUrl, ({ request }) => {
        requests.push(request.url);
        return HttpResponse.text("line 1\nline 2");
      }),
    );
    renderPanel();
    await settleBackgroundWork();
    expect(requests).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: /Standard output/ }));
    expect(await screen.findByText("line 2")).toBeInTheDocument();
    expect(requests).toHaveLength(1);
  });

  it("shows why the output failed to load and retries it", async () => {
    server.use(
      http.get(stdoutUrl, () =>
        HttpResponse.json(
          { error: outageMessage, code: "upstream_timeout" },
          { status: 504 },
        ),
      ),
    );

    renderPanel();
    await userEvent.click(screen.getByRole("button", { name: /standard output/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`Failed to load output: ${outageMessage}`);

    let releaseRetry: () => void = () => undefined;
    server.use(
      http.get(stdoutUrl, async () => {
        await new Promise<void>((resolve) => {
          releaseRetry = resolve;
        });
        return new HttpResponse("Assembly complete.\n", {
          headers: { "Content-Type": "text/plain" },
        });
      }),
    );
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(
      await within(alert).findByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    expect(screen.queryByText("Loading…")).toBeNull();

    act(() => {
      releaseRetry();
    });

    expect(await screen.findByText("Assembly complete.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls back to a description when the failure carries no message", async () => {
    server.use(
      http.get(stdoutUrl, () => HttpResponse.json({ error: " " }, { status: 500 })),
    );

    renderPanel();
    await userEvent.click(screen.getByRole("button", { name: /standard output/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load output: The job service did not return this output.",
    );
  });
});

describe("JobDetailsPanel for a run that is not a BV-BRC job", () => {
  const run: JobListItem = {
    id: "sub_74b49b49",
    app: "Vaxpipe",
    status: "running",
    submit_time: "2026-12-02T10:00:00Z",
    owner: "",
    parameters: {},
    externalRun: { href: "/services/vaxpipe/runs/sub_74b49b49" },
  };

  it("shows the run note with its link and requests no output", async () => {
    const requests: string[] = [];
    server.use(
      http.get(/\/api\/services\/app-service\/jobs\//, ({ request }) => {
        requests.push(request.url);
        return HttpResponse.text("");
      }),
    );
    render(<JobDetailsPanel job={run} />, {
      wrapper: createQueryClientWrapper(),
    });
    await settleBackgroundWork();
    expect(
      screen.getByText(/Vaxpipe runs keep their logs on the run page/),
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("links to the run's own page and offers no BV-BRC output to fetch by its id", () => {
    render(<JobDetailsPanel job={run} />, {
      wrapper: createQueryClientWrapper(),
    });

    const runLink = screen.getByRole("link", { name: "Open run page" });
    expect(runLink).toHaveAttribute("href", "/services/vaxpipe/runs/sub_74b49b49");
    expect(runLink).toHaveAttribute("data-prefetch", "false");
    expect(screen.queryByRole("button", { name: /standard output/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /error output/i })).toBeNull();
    expect(screen.getAllByText("sub_74b49b49").length).toBeGreaterThan(0);
  });
});

describe("JobDetailsPanel service name (DXKBCORE-409)", () => {
  it("names the service from its app id, not the backend's app_spec label", () => {
    render(
      <JobDetailsPanel
        job={{
          ...job,
          app: "Homology",
          app_spec: {
            id: "Homology",
            script: "App-Homology",
            label: "Perform homology searches",
            description: "Perform homology searches on sequence data",
          },
        }}
      />,
      { wrapper: createQueryClientWrapper() },
    );
    const service = screen.getByText("Service").closest("dt")?.nextElementSibling;
    expect(service).toHaveTextContent("BLAST");
    expect(screen.queryByText("Perform homology searches")).toBeNull();
    // The raw id stays visible as the Application.
    expect(screen.getByText("Homology")).toBeInTheDocument();
  });
});

describe("JobDetailsPanel band", () => {
  function bandFor(status: JobListItem["status"]) {
    const { unmount } = render(<JobDetailsPanel job={{ ...job, status }} />, {
      wrapper: createQueryClientWrapper(),
    });
    const tone = screen.getByTestId("panel-band").getAttribute("data-tone");
    unmount();
    return tone;
  }

  it("tones the band by the job's status, raw statuses included", () => {
    expect(bandFor("failed")).toBe("destructive");
    expect(bandFor("error")).toBe("destructive");
    expect(bandFor("in-progress")).toBe("warning");
    expect(bandFor("pending")).toBe("info");
    expect(bandFor("completed")).toBe("success");
    expect(bandFor("cancelled")).toBe("neutral");
    expect(bandFor("something-new" as JobListItem["status"])).toBe("neutral");
  });

  it("names the job in the band's focus-target heading", () => {
    renderPanel();
    expect(
      screen.getByRole("heading", { level: 3, name: job.id }),
    ).toHaveAttribute("tabindex", "-1");
  });

  it("lists Timeline and Job open and Parameters collapsed", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "Timeline" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Job" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Parameters" })).toHaveAttribute("aria-expanded", "false");
  });
});

describe("JobDetailsPanel details", () => {
  function renderJob(overrides: Partial<JobListItem>) {
    return render(<JobDetailsPanel job={{ ...job, ...overrides }} />, {
      wrapper: createQueryClientWrapper(),
    });
  }

  function dots() {
    return Array.from(
      document.querySelectorAll('[data-slot="timeline-dot"]'),
    ).map((dot) => dot.getAttribute("data-state"));
  }

  it("draws the Timeline with markers, ending in the status colour", () => {
    renderJob({
      status: "completed",
      start_time: "2026-10-19T10:00:00Z",
      completed_time: "2026-10-19T10:07:33Z",
    });
    expect(document.querySelector("dl[data-marker]")).not.toBeNull();
    expect(dots()).toEqual(["reached", "reached", "done"]);
  });

  it("marks stops not reached yet and says Not yet", () => {
    renderJob({ status: "running", start_time: "2026-10-19T10:00:00Z" });
    expect(dots()).toEqual(["reached", "reached", "pending"]);
    expect(screen.getByText("Not yet")).toBeInTheDocument();
    // A job still going waits on Completed.
    expect(screen.getByText("Completed", { selector: "dt span" })).toBeInTheDocument();
  });

  it("labels a going job's end Ended, as its dot, once it carries an end time its status has not caught up with", () => {
    renderJob({
      status: "running",
      start_time: "2026-10-19T10:00:00Z",
      completed_time: "2026-10-19T10:07:33Z",
    });
    expect(screen.getByText("Ended", { selector: "dt span" })).toBeInTheDocument();
    expect(screen.queryByText("Completed", { selector: "dt span" })).toBeNull();
    expect(dots()[2]).toBe("ended");
  });

  it("ends a failed, error or cancelled job's Timeline accordingly", () => {
    const end = { completed_time: "2026-10-19T10:07:33Z" };
    const { unmount } = renderJob({ status: "error", ...end });
    expect(dots()[2]).toBe("failed");
    expect(screen.getByText("Failed")).toBeInTheDocument();
    unmount();
    renderJob({ status: "cancelled", ...end });
    expect(dots()[2]).toBe("ended");
    expect(screen.getByText("Cancelled", { selector: "dt span" })).toBeInTheDocument();
  });

  it("labels an unrecognised status's last stop Ended, not Completed", () => {
    renderJob({
      status: "mystery" as JobListItem["status"],
      completed_time: "2026-10-19T10:07:33Z",
    });
    expect(screen.getByText("Ended", { selector: "dt span" })).toBeInTheDocument();
    expect(screen.queryByText("Completed", { selector: "dt span" })).toBeNull();
    expect(dots()[2]).toBe("ended");
  });

  it("says how long a finished job ran, and how long a failed one lasted", () => {
    const times = {
      start_time: "2026-10-19T10:00:00Z",
      completed_time: "2026-10-19T10:07:33Z",
    };
    const { unmount } = renderJob({ status: "completed", ...times });
    expect(screen.getByText("Ran 7m 33s")).toBeInTheDocument();
    unmount();
    const second = renderJob({ status: "error", ...times });
    expect(screen.getByText("Failed after 7m 33s")).toBeInTheDocument();
    second.unmount();
    renderJob({ status: "running", ...times });
    expect(screen.queryByText(/^Ran /)).toBeNull();
  });

  it("falls back to the task's elapsed time", () => {
    renderJob({ status: "completed", elapsed_time: 90 });
    expect(screen.getByText("Ran 1m 30s")).toBeInTheDocument();
  });

  it("lists parameters, structured values as JSON", async () => {
    renderJob({
      parameters: { output_path: "/u/home", db_type: "dna", ids: ["a", "b"] },
    });
    await userEvent.click(screen.getByRole("button", { name: "Parameters" }));
    expect(screen.getByText("DB type")).toBeInTheDocument();
    expect(screen.getByText("IDs")).toBeInTheDocument();
    expect(screen.getByText("dna")).toBeInTheDocument();
    expect(screen.getByText('["a","b"]')).toBeInTheDocument();
  });

  it("says None available for a job with no parameters", async () => {
    renderJob({ parameters: {} });
    await userEvent.click(screen.getByRole("button", { name: "Parameters" }));
    expect(screen.getByText("None available")).toBeInTheDocument();
  });

  it("shows the output path with a copy button, only when the job has one", () => {
    const { unmount } = renderJob({ output_path: "/u@bvbrc/home/out" });
    expect(screen.getByText("Output path")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy Output path" }),
    ).toBeInTheDocument();
    unmount();
    renderJob({});
    expect(screen.queryByText("Output path")).toBeNull();
  });

  it("starts each newly selected job with its logs closed and unread", async () => {
    const requests: string[] = [];
    server.use(
      http.get(/\/api\/services\/app-service\/jobs\/[^/]+\/stdout/, ({ request }) => {
        requests.push(request.url);
        return HttpResponse.text("hello");
      }),
    );
    const view = render(<JobDetailsPanel job={job} />, {
      wrapper: createQueryClientWrapper(),
    });
    await userEvent.click(screen.getByRole("button", { name: /Standard output/ }));
    expect(await screen.findByText("hello")).toBeInTheDocument();
    expect(requests).toHaveLength(1);

    view.rerender(<JobDetailsPanel job={{ ...job, id: "9000002" }} />);
    await settleBackgroundWork();
    expect(
      screen.getByRole("button", { name: /Standard output/ }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(requests).toHaveLength(1);
  });
});
