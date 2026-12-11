import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useJobsUrlState } from "@/hooks/services/jobs/use-jobs-url-state";
import { parseJobsUrlState } from "@/lib/jobs/jobs-url-state";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import { JobsFilters } from "../jobs-filters";

vi.mock("next/navigation", async () =>
  (await import("@/test-helpers/history-navigation")).historyNavigationMock({
    pathname: "/jobs",
  }),
);

stubMenuLayout();

/** The Jobs page's own wiring: the filters read and write the URL through the jobs URL state hook. */
function JobsFiltersHarness() {
  const [state, setState] = useJobsUrlState();
  return (
    <JobsFilters
      statuses={state.statuses}
      onStatusesChange={(statuses) => {
        setState({ statuses, page: 1 });
      }}
      service={state.service}
      onServiceChange={(service) => {
        setState({ service, page: 1 });
      }}
      services={["GenomeAssembly2", "Homology"]}
      statusSummary={{ failed: 2, error: 1, running: 4, completed: 9 }}
      appSummary={{ GenomeAssembly2: 3, Homology: 2 }}
    />
  );
}

const urlState = () =>
  parseJobsUrlState(new URLSearchParams(window.location.search));
const values = (label: string) =>
  screen.getByRole("listbox", { name: `${label} values` });
const option = (label: string, name: RegExp) =>
  within(values(label)).getByRole("option", { name });

beforeEach(() => {
  history.replaceState(null, "", "/jobs");
});

describe("JobsFilters URL round-trip", () => {
  it("Status picks add to a set in the URL and parse back; Service stays single", async () => {
    const user = userEvent.setup();
    render(<JobsFiltersHarness />);

    await user.click(screen.getByRole("button", { name: /^filters/i }));
    await screen.findByRole("listbox", { name: "Status values" });
    await user.click(option("Status", /Failed/));
    await user.click(option("Status", /Running/));

    expect(urlState().statuses).toEqual(["running", "failed"]);
    expect(window.location.search).toBe("?status=running&status=failed");
    expect(values("Status")).toHaveAttribute("aria-multiselectable", "true");
    expect(option("Status", /Failed/)).toHaveAttribute("aria-selected", "true");
    // A group's count sums its raw statuses (failed + error).
    expect(option("Status", /Failed/)).toHaveTextContent("3");

    await user.click(option("Status", /Failed/));
    expect(urlState().statuses).toEqual(["running"]);

    await user.click(
      within(screen.getByRole("listbox", { name: "Filters" })).getByRole(
        "option",
        { name: /^Service/ },
      ),
    );
    expect(values("Service")).toHaveAttribute("aria-multiselectable", "false");
    await user.click(option("Service", /Genome Assembly/));
    await user.click(option("Service", /BLAST/));

    // A second service replaces the first.
    expect(urlState()).toMatchObject({
      statuses: ["running"],
      service: "Homology",
    });
    expect(option("Service", /BLAST/)).toHaveAttribute("aria-selected", "true");
    expect(option("Service", /Genome Assembly/)).toHaveAttribute(
      "aria-selected",
      "false",
    );

    // Picking the chosen service again clears it.
    await user.click(option("Service", /BLAST/));
    expect(urlState().service).toBe("all");
  });

  it("shows the picks from the address", async () => {
    history.replaceState(
      null,
      "",
      "/jobs?status=queued&status=completed&service=Homology",
    );
    const user = userEvent.setup();
    render(<JobsFiltersHarness />);

    await user.click(
      screen.getByRole("button", { name: "Filters, 2 active" }),
    );

    // The menu's popup loads on the first open.
    const facets = await screen.findByRole("listbox", { name: "Filters" });
    expect(
      within(facets).getByRole("option", { name: "Status: Queued, Completed" }),
    ).toBeInTheDocument();
    expect(
      within(facets).getByRole("option", { name: "Service: BLAST" }),
    ).toBeInTheDocument();
    expect(option("Status", /Queued/)).toHaveAttribute("aria-selected", "true");
    expect(option("Status", /Running/)).toHaveAttribute("aria-selected", "false");
  });
});
