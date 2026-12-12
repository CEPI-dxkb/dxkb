import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JobsFooter } from "../jobs-footer";

function renderFooter(
  overrides: Partial<Parameters<typeof JobsFooter>[0]> = {},
) {
  const handlers = {
    onPage: vi.fn(),
    onPageSizeChange: vi.fn(),
    onToggleStatus: vi.fn(),
    onRefresh: vi.fn(),
  };
  render(
    <JobsFooter
      status="ready"
      offset={0}
      limit={25}
      totalOnPage={25}
      totalTasks={60}
      filtered={false}
      statuses={[]}
      statusSummary={{ failed: 2, running: 1 }}
      updatedAt={undefined}
      refreshing={false}
      pollSeconds={10}
      {...handlers}
      {...overrides}
    />,
  );
  return handlers;
}

describe("JobsFooter", () => {
  it("reads out the selection beside the range and clears it", async () => {
    const onClear = vi.fn();
    renderFooter({ selection: { count: 1234, onClear } });
    expect(screen.getByText("1,234 selected")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("says nothing about a selection that is empty", () => {
    renderFooter({ selection: { count: 0, onClear: vi.fn() } });
    expect(screen.queryByText(/selected/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear selection" })).toBeNull();
  });

  it("shows the range, the page size and the pager, and pages through them", async () => {
    const { onPage, onPageSizeChange } = renderFooter();
    expect(screen.getByText("Showing 1-25 of 60 jobs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prev page" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPage).toHaveBeenCalledWith(2);
    await userEvent.click(screen.getByRole("button", { name: "3" }));
    expect(onPage).toHaveBeenCalledWith(3);
    await userEvent.click(
      screen.getByRole("combobox", { name: "Rows per page" }),
    );
    await userEvent.click(await screen.findByRole("option", { name: "50 / page" }));
    expect(onPageSizeChange).toHaveBeenCalledWith(50);
  });

  it("says the first read is loading and a failed one is unavailable, with no pager", () => {
    const { unmount } = render(
      <JobsFooter
        status="loading"
        offset={0}
        limit={25}
        totalOnPage={0}
        totalTasks={0}
        filtered={false}
        statuses={[]}
        statusSummary={undefined}
        updatedAt={undefined}
        refreshing={false}
        pollSeconds={10}
        onPage={vi.fn()}
        onPageSizeChange={vi.fn()}
        onToggleStatus={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText("Loading jobs…")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
    unmount();
    renderFooter({ status: "error", totalTasks: 0, totalOnPage: 0 });
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("keeps the way back on a later page that failed to load", async () => {
    const { onPage } = renderFooter({
      status: "error",
      offset: 25,
      totalTasks: 0,
      totalOnPage: 0,
    });
    await userEvent.click(screen.getByRole("button", { name: "1" }));
    expect(onPage).toHaveBeenCalledWith(1);
  });

  it("keeps the pager on a failed list whose Vaxpipe runs fill more than a page, beside the unavailable range", async () => {
    const { onPage } = renderFooter({
      status: "error",
      offset: 0,
      totalTasks: 30,
      totalOnPage: 25,
    });
    expect(screen.getByText("Results unavailable")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it("offers no pager on a failed list whose runs fit one page", () => {
    renderFooter({ status: "error", offset: 0, totalTasks: 10, totalOnPage: 10 });
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("keeps the way back on a later page a successful read says is empty", async () => {
    const { onPage } = renderFooter({ offset: 25, totalTasks: 0, totalOnPage: 0 });
    expect(screen.getByText("No jobs found")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Prev page" }));
    expect(onPage).toHaveBeenCalledWith(1);
  });

  it("says the page is loading while another read's rows stand in, and keeps the pager", () => {
    renderFooter({ pending: true, offset: 50, totalTasks: 51, totalOnPage: 25 });
    expect(screen.getByText("Loading jobs…")).toBeInTheDocument();
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.getByRole("navigation", { name: "Pagination" })).toBeInTheDocument();
  });

  it("refuses Refresh while a read is in flight", async () => {
    const { onRefresh } = renderFooter({ refreshing: true });
    const refresh = screen.getByRole("button", { name: /^Updated/ });
    expect(refresh).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(refresh);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("says an empty list has no jobs, with no pager", () => {
    renderFooter({ totalTasks: 0, totalOnPage: 0 });
    expect(screen.getByText("No jobs found")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("says the filters matched nothing, as the table's row does, for an empty filtered list", () => {
    renderFooter({ totalTasks: 0, totalOnPage: 0, filtered: true });
    expect(screen.getByText("No jobs match your filters")).toBeInTheDocument();
    expect(screen.queryByText("No jobs found")).toBeNull();
  });

  it("says the filters matched nothing when the search hides every row of a page, and keeps the pager", () => {
    renderFooter({ totalTasks: 60, totalOnPage: 0, filtered: true });
    expect(screen.getByText("No jobs match your filters")).toBeInTheDocument();
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });

  it("stops the pages and the range at a status filter's read cap", () => {
    renderFooter({
      offset: 0,
      limit: 200,
      totalTasks: 12345,
      readCap: { rows: 5000, footerAdvice: "Narrow the dates to page further." },
    });
    expect(
      screen.getByText(
        "Showing the first 5,000 of 12,345 jobs. Narrow the dates to page further.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "25" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "26" })).toBeNull();
  });

  it("says the counts are unavailable in place of the chips", () => {
    renderFooter({
      statusSummary: undefined,
      summaryError: "The job service did not respond",
    });
    expect(
      screen.getByText("Counts unavailable: The job service did not respond"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /failed/ })).toBeNull();
  });

  it("toggles a status chip", async () => {
    const { onToggleStatus } = renderFooter({ statuses: ["failed"] });
    expect(screen.getByRole("button", { name: "2 failed" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "1 running" }));
    expect(onToggleStatus).toHaveBeenCalledWith("running");
  });
});
