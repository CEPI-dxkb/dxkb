import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { fluHashDebounceMs } from "@/hooks/views/use-influenza-hash";
import { fluOptionsFromBuckets, mapFluOptions } from "@/lib/influenza-search/option-lists";
import { parseFluHash } from "@/lib/influenza-search/url-state";

import { InfluenzaSearch } from "../influenza-search";
import { closeList, distinctOptions, pushedRql as pushedRqlOf, renderForm, searchButton } from "./form-test-utils";

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

// The country list is the real one (the facet buckets the Data API returns, cleaned
// as the hook cleans them): the Data API stores the United States as "USA".
vi.mock("@/hooks/views/use-influenza-options", () => ({
  useInfluenzaOptions: () =>
    mapFluOptions((key) =>
      key === "isolationCountry"
        ? {
            options: fluOptionsFromBuckets("isolationCountry", [
              { value: "USA", count: 218_100 },
              { value: "United Kingdom", count: 3_001 },
              { value: "United Arab Emirates", count: 52 },
              { value: "Canada", count: 11_183 },
              { value: "Uruguay", count: 20 },
            ]),
            isLoading: false,
            error: null,
            retry: vi.fn(),
            retrying: false,
          }
        : distinctOptions()[key],
    ),
}));

const formPath = "/advanced-search/influenza";

function country() {
  return screen.getByRole("combobox", { name: "Country (select up to 5)" });
}

function removeButtons() {
  return screen
    .queryAllByRole("button", { name: /^Remove / })
    .map((button) => button.getAttribute("aria-label"));
}

/** A bookmark of a genome search with these countries chosen, as the form writes it. */
function bookmarkWithCountries(countries: string[]): string {
  const json = JSON.stringify({
    version: 1,
    dataType: "genome",
    virusTypes: ["A"],
    fields: { isolationCountry: countries },
    accessions: "",
    advanced: [],
    showAdvanced: false,
  });
  return `${formPath}#fluSearch=${encodeURIComponent(json)}`;
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("InfluenzaSearch Country: the United States is stored as USA", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("finds United States by typing 'united', and lists it in alphabetical place", async () => {
    const user = renderForm();

    await user.type(country(), "united");

    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "United Arab Emirates52",
      "United Kingdom3,001",
      "United States218,100",
    ]);
  });

  it.each([["usa"], ["us"], ["america"], ["united states"]])("finds United States by typing %j", async (query) => {
    const user = renderForm();

    await user.type(country(), query);

    expect(screen.getByRole("option", { name: /^United States/ })).toBeInTheDocument();
  });

  it("shows a United States chip and the State select, and searches, bookmarks and counts USA", async () => {
    const user = renderForm();
    expect(screen.queryByLabelText("State")).not.toBeInTheDocument();

    await user.type(country(), "united");
    await user.click(await screen.findByRole("option", { name: /^United States/ }));

    expect(removeButtons()).toEqual(["Remove United States"]);
    expect(screen.getByLabelText("State")).toBeInTheDocument();

    await closeList(user);
    await user.click(searchButton());
    expect(pushedRqlOf(mockPush)).toContain("eq(isolation_country,USA)");

    await waitFor(
      () => {
        expect(parseFluHash(window.location.hash)?.state.isolationCountry).toEqual(["USA"]);
      },
      { timeout: fluHashDebounceMs + 1_000 },
    );
  });

  it("hides the State select for a country that is not the United States", async () => {
    const user = renderForm();

    await user.type(country(), "united kingdom");
    await user.click(await screen.findByRole("option", { name: /^United Kingdom/ }));

    expect(removeButtons()).toEqual(["Remove United Kingdom"]);
    expect(screen.queryByLabelText("State")).not.toBeInTheDocument();
  });

  it("shows a restored USA as a United States chip, with the State select", () => {
    window.history.replaceState(null, "", bookmarkWithCountries(["USA"]));

    render(<InfluenzaSearch />);

    expect(removeButtons()).toEqual(["Remove United States"]);
    expect(screen.getByLabelText("State")).toBeInTheDocument();
  });

  it("shows a restored value the list lacks as it is stored", () => {
    window.history.replaceState(null, "", bookmarkWithCountries(["USA", "Atlantis"]));

    render(<InfluenzaSearch />);

    expect(removeButtons()).toEqual(["Remove United States", "Remove Atlantis"]);
  });

  it("searches a restored USA bookmark for USA", async () => {
    window.history.replaceState(null, "", bookmarkWithCountries(["USA"]));
    const user = userEvent.setup();
    render(<InfluenzaSearch />);

    await user.click(searchButton());

    expect(pushedRqlOf(mockPush)).toContain("eq(isolation_country,USA)");
  });
});
