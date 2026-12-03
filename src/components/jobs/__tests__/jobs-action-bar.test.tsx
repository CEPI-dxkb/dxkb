import { render, screen } from "@testing-library/react";
import type { JobListItem } from "@/types/workspace";
import { JobsActionBar } from "../jobs-action-bar";

function jobWith(status: JobListItem["status"]): JobListItem {
  return {
    id: "1",
    app: "GenomeAssembly2",
    status,
    submit_time: "2026-10-19T09:55:00Z",
    parameters: {},
  } as unknown as JobListItem;
}

describe("JobsActionBar kill", () => {
  it.each(["queued", "pending", "init", "running", "in-progress"] as const)(
    "is offered for a %s job",
    (status) => {
      render(<JobsActionBar selection={[jobWith(status)]} onAction={vi.fn()} />);
      expect(screen.getByRole("button", { name: "KILL" })).toBeInTheDocument();
    },
  );

  it.each(["completed", "failed", "deleted"] as const)(
    "is not offered for a %s job",
    (status) => {
      render(<JobsActionBar selection={[jobWith(status)]} onAction={vi.fn()} />);
      expect(screen.queryByRole("button", { name: "KILL" })).toBeNull();
    },
  );

  it("is not offered when one selected job is finished", () => {
    render(
      <JobsActionBar
        selection={[jobWith("pending"), jobWith("completed")]}
        onAction={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "KILL" })).toBeNull();
  });
});

describe("JobsActionBar for a run that is not a BV-BRC job", () => {
  const run = {
    ...jobWith("running"),
    app: "Vaxpipe",
    externalRun: { href: "/services/vaxpipe/runs/sub_1" },
  } satisfies JobListItem;

  // What Kill and View do for a run is decided by the Jobs browser and tested in
  // jobs-browser-vaxpipe.test.tsx; the bar only offers them.
  it("offers View and Kill for a running run", () => {
    render(<JobsActionBar selection={[run]} onAction={vi.fn()} />);

    expect(screen.getByRole("button", { name: "VIEW" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "KILL" })).toBeInTheDocument();
  });

  it("does not offer Rerun, since the runs list holds no parameters to refill the form from", () => {
    render(<JobsActionBar selection={[run]} onAction={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "RERUN" })).toBeNull();
    // A BV-BRC job's Rerun is unchanged.
    render(<JobsActionBar selection={[jobWith("completed")]} onAction={vi.fn()} />);
    expect(screen.getByRole("button", { name: "RERUN" })).toBeInTheDocument();
  });

  it("does not offer Show, which needs an output folder the list does not give", () => {
    render(<JobsActionBar selection={[run]} onAction={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "SHOW" })).toBeNull();
  });
});
