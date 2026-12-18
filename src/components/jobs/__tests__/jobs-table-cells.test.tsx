import { render, screen } from "@testing-library/react";
import { defaultJobsColumnOrder } from "@/lib/jobs/constants";
import type { JobListItem, JobStatus } from "@/types/workspace";
import { renderJobCell } from "../jobs-table-cells";

const job: JobListItem = {
  id: "job-running",
  app: "GenomeAssembly2",
  status: "running",
  submit_time: "2026-04-20T07:50:00Z",
  start_time: "2026-04-20T07:55:00Z",
  owner: "e2e-test-user",
  parameters: { output_file: "assembly-out" },
};

/** The columns whose text is secondary to the service name. */
const mutedColumns = [
  "status",
  "id",
  "output_name",
  "submit_time",
  "start_time",
  "completed_time",
];

describe("renderJobCell", () => {
  // The rows are grid rows: a selected one is `grid-selected`, where `muted-foreground` falls to
  // 3.5:1 in dxkb-light (axe, a11y deep tier "jobs/row-selected"). `grid-muted-foreground` is the
  // muted text the theme contrast test keeps at 4.5:1 on every grid fill.
  it.each(mutedColumns)(
    "draws the %s cell's muted text in the grid's muted token",
    (columnId) => {
      const { container } = render(<>{renderJobCell(job, columnId)}</>);
      expect(
        container.querySelector(".text-grid-muted-foreground"),
      ).not.toBeNull();
    },
  );

  it.each(defaultJobsColumnOrder)(
    "never draws the %s cell in the page's muted token",
    (columnId) => {
      const { container } = render(<>{renderJobCell(job, columnId)}</>);
      expect(container.querySelector(".text-muted-foreground")).toBeNull();
    },
  );

  it("shows a status the app does not know as it is", () => {
    render(
      <>{renderJobCell({ ...job, status: "mystery" as JobStatus }, "status")}</>,
    );

    expect(screen.getByText("mystery")).toBeInTheDocument();
  });
});
