import { act, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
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
    const service = screen.getByText("Service").nextElementSibling;
    expect(service).toHaveTextContent("BLAST");
    expect(screen.queryByText("Perform homology searches")).toBeNull();
    // The raw id stays visible as the Application.
    expect(screen.getByText("Homology")).toBeInTheDocument();
  });
});
