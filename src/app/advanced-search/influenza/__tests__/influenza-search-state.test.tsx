import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { FacetBucket } from "@/lib/data-api/types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { InfluenzaSearch } from "../influenza-search";
import { closeList, listedOptions, pushedRql as pushedRqlOf, searchButton } from "./form-test-utils";

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const fluLineage = "in(taxon_lineage_ids,(2955291,2955465,2955935,2955744))";

const facetAnswers: Record<string, FacetBucket[]> = {
  isolation_country: [
    { value: "USA", count: 218_100 },
    { value: "Canada", count: 11_183 },
  ],
  state_province: [
    { value: "Texas", count: 9 },
    { value: "Iowa", count: 5 },
  ],
};

/** The facet reads the form makes (the real `useInfluenzaOptions` runs), answered per field. */
function serveFacets() {
  const reads: { field: string; rql: string }[] = [];
  for (const resource of ["genome", "genome_feature"]) {
    server.use(
      http.get(`/api/data/${resource}`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        const field = params.get("facet") ?? "";
        reads.push({ field, rql: params.get("rql") ?? "" });
        return HttpResponse.json({
          rows: [],
          total: 0,
          facets: { [field]: facetAnswers[field] ?? [] },
          page: 1,
          pageSize: 1,
        });
      }),
    );
  }
  return reads;
}

/** The form at a clean address with the real option lists; the hook needs a query client. */
function renderFormWithLists() {
  window.history.replaceState(null, "", "/");
  const user = userEvent.setup();
  render(<InfluenzaSearch />, { wrapper: createQueryClientWrapper() });
  return user;
}

function country() {
  return screen.getByRole("combobox", { name: "Country (select up to 5)" });
}

async function chooseUnitedStates(user: ReturnType<typeof userEvent.setup>) {
  await user.type(country(), "united");
  await user.click(await screen.findByRole("option", { name: /^United States/ }));
  // The pick leaves the Country list open; close it, as the next step is another control.
  await closeList(user);
}

function pushedRql(): string {
  return pushedRqlOf(mockPush);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("InfluenzaSearch State: shown only with the United States, and listed for it", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("has no State select on a fresh form, and reads no State list", async () => {
    const reads = serveFacets();

    renderFormWithLists();

    await waitFor(() => {
      expect(reads.map((read) => read.field)).toContain("isolation_country");
    });
    expect(screen.queryByLabelText("State")).not.toBeInTheDocument();
    expect(reads.map((read) => read.field)).not.toContain("state_province");
  });

  it("shows State once United States is chosen, listing the states read for the United States alone", async () => {
    const reads = serveFacets();
    const user = renderFormWithLists();

    await chooseUnitedStates(user);

    const state = await screen.findByLabelText("State");
    await waitFor(() => {
      expect(reads.filter((read) => read.field === "state_province")).toEqual([
        { field: "state_province", rql: `and(${fluLineage},eq(isolation_country,USA))` },
      ]);
    });
    await waitFor(async () => {
      expect(await listedOptions(user, state)).toEqual(["Any", "Iowa5", "Texas9"]);
    });
  });

  it("does not show State for another country", async () => {
    serveFacets();
    const user = renderFormWithLists();

    await user.type(country(), "canada");
    await user.click(await screen.findByRole("option", { name: /^Canada/ }));

    expect(screen.getByRole("button", { name: "Remove Canada" })).toBeInTheDocument();
    expect(screen.queryByLabelText("State")).not.toBeInTheDocument();
  });

  it("hides State and drops a chosen state when the United States chip is removed", async () => {
    serveFacets();
    const user = renderFormWithLists();

    await chooseUnitedStates(user);
    await user.click(await screen.findByLabelText("State"));
    await user.click(await screen.findByRole("option", { name: /^Texas/ }));
    await user.click(searchButton());
    expect(pushedRql()).toContain("eq(state_province,Texas)");
    mockPush.mockClear();

    await user.click(screen.getByRole("button", { name: "Remove United States" }));

    expect(screen.queryByLabelText("State")).not.toBeInTheDocument();
    await user.click(searchButton());
    expect(pushedRql()).not.toContain("state_province");
    mockPush.mockClear();

    // The Texas choice did not wait in the background: United States again shows State blank.
    await chooseUnitedStates(user);
    expect(await screen.findByLabelText("State")).toHaveValue("");
    await user.click(searchButton());
    const rql = pushedRql();
    expect(rql).toContain("eq(isolation_country,USA)");
    expect(rql).not.toContain("state_province");
  });
});
