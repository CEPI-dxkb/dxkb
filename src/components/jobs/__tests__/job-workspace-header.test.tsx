import { render, screen } from "@testing-library/react";
import { formatTime, getJobResultHref } from "@/lib/jobs/formatting";
import type { JobListItem } from "@/types/workspace";
import { JobWorkspaceHeader } from "../job-workspace-header";

function task(overrides: Partial<JobListItem> = {}): JobListItem {
  return {
    id: "123",
    app: "Homology",
    status: "completed",
    submit_time: "2026-11-25T10:00:00Z",
    start_time: "2026-11-25T10:01:00Z",
    completed_time: "2026-11-25T10:02:05Z",
    owner: "user@bvbrc",
    parameters: { output_path: "/user@bvbrc/home", output_file: "blast1" },
    ...overrides,
  };
}

/** The muted line after the status badge: the job id, the app's facts, the finish time and the run time. */
function factsLine(): HTMLElement {
  const facts = screen.getByText("Job 123").parentElement;
  if (!facts) throw new Error("No facts line");
  return facts;
}

describe("JobWorkspaceHeader", () => {
  it("labels the page and names the job by its output in the breadcrumb", () => {
    render(<JobWorkspaceHeader task={task()} />);

    expect(screen.getByText("Job View")).toBeInTheDocument();
    // "Jobs » BLAST » blast1": the two ancestors are links, the job is the heading.
    expect(screen.getByRole("link", { name: "Jobs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "BLAST" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "blast1" }),
    ).toBeInTheDocument();
  });

  it("links Jobs to the list and the service crumb to the list filtered by service", () => {
    render(<JobWorkspaceHeader task={task()} />);

    expect(screen.getByRole("link", { name: "Jobs" })).toHaveAttribute(
      "href",
      "/jobs",
    );
    expect(screen.getByRole("link", { name: "BLAST" })).toHaveAttribute(
      "href",
      "/jobs?service=Homology",
    );
  });

  it("names a service the app has no display name for by splitting its id", () => {
    render(<JobWorkspaceHeader task={task({ app: "SomeNewService" })} />);

    expect(
      screen.getByRole("link", { name: "Some New Service" }),
    ).toHaveAttribute("href", "/jobs?service=SomeNewService");
  });

  it("shows the job's status, as plain text: the job page owns the one live region that announces a change", () => {
    render(<JobWorkspaceHeader task={task()} />);

    expect(screen.getByRole("banner")).toHaveTextContent(
      "Job status: Completed",
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("indents the status badge one step from the job's name on the badge's own span, with no wrapper around it", () => {
    render(<JobWorkspaceHeader task={task()} />);

    const badge = screen.getByText("Job status:").closest("span.self-center");
    expect(badge).toHaveClass("ml-1", "flex", "shrink-0", "self-center");
    // The badge's span sits straight in the breadcrumb line, beside the job's name.
    expect(badge?.previousElementSibling).toBe(
      screen.getByRole("heading", { level: 1, name: "blast1" }),
    );
  });

  it("shows the job id, when it finished and its run time", () => {
    render(<JobWorkspaceHeader task={task()} />);

    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent(/Job 123/);
    expect(header).toHaveTextContent(
      `Finished ${formatTime("2026-11-25T10:02:05Z")}`,
    );
    expect(header).toHaveTextContent("Run time 1m 5s");
  });

  it("puts the app's own facts after the job id and before the finish time", () => {
    render(<JobWorkspaceHeader task={task()} facts={["blastn", "2 queries"]} />);

    expect(screen.getByRole("banner")).toHaveTextContent(
      /Job 123.*blastn.*2 queries.*Finished.*Run time/,
    );
  });

  it("separates the facts with a dot a screen reader hears as a comma", () => {
    render(<JobWorkspaceHeader task={task()} facts={["blastn"]} />);

    // id, blastn, Finished, Run time: three separators.
    const facts = factsLine();
    expect(facts.querySelectorAll("[aria-hidden='true']")).toHaveLength(3);
    expect(facts.querySelectorAll(".sr-only")).toHaveLength(3);
    expect(facts.querySelector(".sr-only")).toHaveTextContent(",");
  });

  it("has no separator for an extra fact without any", () => {
    render(<JobWorkspaceHeader task={task()} facts={[]} />);

    // id, Finished, Run time: two separators.
    expect(factsLine().querySelectorAll("[aria-hidden='true']")).toHaveLength(
      2,
    );
  });

  it("shows dashes for the times the job did not record", () => {
    render(
      <JobWorkspaceHeader
        task={task({ start_time: undefined, completed_time: undefined })}
      />,
    );

    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent("Finished —");
    expect(header).toHaveTextContent("Run time —");
  });

  it("offers the output folder as an outlined link that keeps its border", () => {
    render(<JobWorkspaceHeader task={task()} />);

    const link = screen.getByRole("link", { name: "Open output folder" });
    expect(link).toHaveAttribute("href", getJobResultHref(task()));
    expect(link).toHaveAttribute("href", "/workspace/user@bvbrc/home/blast1");
    // `cn` merges the base `border-transparent` away; the bare `buttonVariants` string leaves both on the link.
    expect(link).toHaveClass("border-border");
    expect(link).not.toHaveClass("border-transparent");
  });

  it("offers no output folder when the job recorded none", () => {
    render(<JobWorkspaceHeader task={task({ parameters: {} })} />);

    expect(
      screen.queryByRole("link", { name: "Open output folder" }),
    ).toBeNull();
  });

  it("shows the guide icon after the output-folder action", () => {
    render(
      <JobWorkspaceHeader
        task={task()}
        guideUrl="https://example.test/blast.html"
      />,
    );

    const folder = screen.getByRole("link", { name: /open output folder/i });
    const help = screen.getByRole("link", {
      name: "User guide (opens in a new tab)",
    });
    expect(help).toHaveAttribute("href", "https://example.test/blast.html");
    expect(
      folder.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the guide icon when the job has no output folder", () => {
    // `getJobResultHref` returns nothing without an output path and name.
    const withoutOutput = task({ parameters: {} });
    expect(getJobResultHref(withoutOutput)).toBeUndefined();

    render(
      <JobWorkspaceHeader
        task={withoutOutput}
        guideUrl="https://example.test/blast.html"
      />,
    );

    expect(
      screen.queryByRole("link", { name: "Open output folder" }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: "User guide (opens in a new tab)" }),
    ).toBeInTheDocument();
  });

  it("shows no guide icon and no action cluster without a guide or an output folder", () => {
    render(<JobWorkspaceHeader task={task({ parameters: {} })} />);

    expect(
      screen.queryByRole("link", { name: "User guide (opens in a new tab)" }),
    ).toBeNull();
    // Only the breadcrumb block is left in the card.
    expect(screen.getByRole("banner").children).toHaveLength(1);
  });
});
