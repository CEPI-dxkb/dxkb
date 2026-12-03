import { render, screen } from "@testing-library/react";
import { JobsPagination, type JobsListStatus } from "../jobs-pagination";

function renderFooter(status: JobsListStatus | undefined, totalTasks: number) {
  return render(
    <JobsPagination
      status={status}
      offset={0}
      limit={25}
      totalOnPage={Math.min(totalTasks, 25)}
      totalTasks={totalTasks}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
      onPageSizeChange={vi.fn()}
      onPageChange={vi.fn()}
    />,
  );
}

describe("JobsPagination summary", () => {
  it("says the list is loading rather than that there are no jobs", () => {
    renderFooter("loading", 0);
    expect(screen.getByText("Loading jobs…")).toBeInTheDocument();
    expect(screen.queryByText(/no jobs/i)).toBeNull();
  });

  it("shows no count when the list failed", () => {
    renderFooter("error", 0);
    expect(screen.queryByText(/no jobs/i)).toBeNull();
    expect(screen.queryByText(/showing/i)).toBeNull();
    expect(screen.queryByText(/loading/i)).toBeNull();
  });

  it.each([
    [undefined, 0, "No jobs found"],
    ["ready" as const, 0, "No jobs found"],
    ["ready" as const, 40, "Showing 1–25 of 40 jobs"],
    ["ready" as const, 12345, "Showing 1–25 of 12,345 jobs"],
  ])("reports a loaded list (status %s, %d jobs)", (status, total, text) => {
    renderFooter(status, total);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("JobsPagination on a later page", () => {
  it("starts the range at the page's offset and counts pages from the total", () => {
    render(
      <JobsPagination
        offset={25}
        limit={25}
        totalOnPage={17}
        totalTasks={42}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onPageSizeChange={vi.fn()}
        onPageChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Showing 26–42 of 42 jobs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 2" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("button", { name: "Page 3" })).toBeNull();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});
