import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdvancedSearchForm } from "../advanced-search-form";
import {
  advancedSearchSpecs,
  inclusiveDateUpperBound,
  instantDateLowerBound,
} from "../advanced-search-specs";

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

/** The list page and the query the search sent the user to. */
function pushedSearch() {
  expect(mockPush).toHaveBeenCalledTimes(1);
  const href = mockPush.mock.calls[0]?.[0] as string;
  const url = new URL(href, "http://localhost");
  return {
    pathname: url.pathname,
    rql: url.searchParams.get("rql"),
    keyword: url.searchParams.get("keyword"),
  };
}

function GenomeSearch() {
  const spec = advancedSearchSpecs.genome;
  if (!spec) throw new Error("No genome search spec");
  return <AdvancedSearchForm spec={spec} />;
}

beforeEach(() => {
  mockPush.mockClear();
});

describe("Genome advanced search", () => {
  it("sends every filled field to the genome list as one RQL query, with the keyword beside it", async () => {
    const user = userEvent.setup();
    render(<GenomeSearch />);

    await user.type(screen.getByLabelText("Keyword"), " H7N9 ");
    await user.type(screen.getByLabelText("Taxon Name"), "Influenza A virus");
    await user.type(screen.getByLabelText("Genome ID"), "1332244.20");
    await user.type(screen.getByLabelText("Host Name"), "Homo sapiens");
    await user.type(screen.getByLabelText("Isolation Country"), "China");
    await user.type(screen.getByLabelText("From"), "2013-01");
    await user.type(screen.getByLabelText("To"), "2013-12");
    await user.type(screen.getByLabelText("From (bp)"), "10000");
    await user.click(
      screen.getByRole("checkbox", { name: "Complete genomes only" }),
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedSearch()).toEqual({
      pathname: "/genome",
      rql:
        "and(eq(genome_id,1332244.20),eq(taxon_lineage_names,Influenza A virus)," +
        "eq(host_name,Homo sapiens),eq(isolation_country,China),eq(genome_status,Complete)," +
        "and(ge(collection_date,2013-01),le(collection_date,2013-12-31T23%3A59%3A59Z)),ge(genome_length,10000))",
      keyword: "H7N9",
    });
  });

  it("escapes RQL punctuation in a typed value", async () => {
    const user = userEvent.setup();
    render(<GenomeSearch />);

    await user.type(
      screen.getByLabelText("Genome Name"),
      "Influenza A virus (A/Shanghai/02/2013(H7N9)), segment 4",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedSearch()).toEqual({
      pathname: "/genome",
      rql: "eq(genome_name,Influenza A virus %28A/Shanghai/02/2013%28H7N9%29%29%2C segment 4)",
      keyword: null,
    });
  });

  it("bounds a range from one side when only its upper end is given", async () => {
    const user = userEvent.setup();
    render(<GenomeSearch />);

    await user.type(screen.getByLabelText("To (bp)"), "50000");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedSearch().rql).toBe("le(genome_length,50000)");
  });

  it("keeps both endpoints of a range whose bounds are equal", async () => {
    const user = userEvent.setup();
    render(<GenomeSearch />);

    await user.type(screen.getByLabelText("From"), "2013");
    await user.type(screen.getByLabelText("To"), "2013");
    await user.type(screen.getByLabelText("From (bp)"), "13500");
    await user.type(screen.getByLabelText("To (bp)"), "13500");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedSearch().rql).toBe(
      "and(and(ge(collection_date,2013),le(collection_date,2013-12-31T23%3A59%3A59Z)),and(ge(genome_length,13500),le(genome_length,13500)))",
    );
  });

  it("ends a full date upper bound on that day's last second and keeps a full lower bound as typed", async () => {
    const user = userEvent.setup();
    render(<GenomeSearch />);

    await user.type(screen.getByLabelText("From"), "2016-12-12");
    await user.type(screen.getByLabelText("To"), "2016-12-12");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedSearch().rql).toBe(
      "and(ge(collection_date,2016-12-12),le(collection_date,2016-12-12T23%3A59%3A59Z))",
    );
  });

  it("opens the whole genome list for an empty search, and after Reset", async () => {
    const user = userEvent.setup();
    render(<GenomeSearch />);

    await user.type(screen.getByLabelText("Host Name"), "Homo sapiens");
    await user.click(
      screen.getByRole("checkbox", { name: "Complete genomes only" }),
    );
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(mockPush).toHaveBeenCalledExactlyOnceWith("/genome");
  });
});

describe("inclusiveDateUpperBound", () => {
  it.each([
    ["2013", "2013-12-31T23%3A59%3A59Z"],
    ["2013-12", "2013-12-31T23%3A59%3A59Z"],
    ["2013-04", "2013-04-30T23%3A59%3A59Z"],
    ["2013-01", "2013-01-31T23%3A59%3A59Z"],
    ["2024-02", "2024-02-29T23%3A59%3A59Z"],
    ["2023-02", "2023-02-28T23%3A59%3A59Z"],
    ["2000-02", "2000-02-29T23%3A59%3A59Z"],
    ["1900-02", "1900-02-28T23%3A59%3A59Z"],
    ["0004-02", "0004-02-29T23%3A59%3A59Z"],
    ["2013-12-05", "2013-12-05T23%3A59%3A59Z"],
    ["2013-12-31", "2013-12-31T23%3A59%3A59Z"],
    ["2024-02-29", "2024-02-29T23%3A59%3A59Z"],
  ])("ends %s at %s", (value, bound) => {
    expect(inclusiveDateUpperBound(value)).toBe(bound);
  });

  it("sorts a date-time stored on the bound's last day inside the bound and the next day outside it", () => {
    const bound = decodeURIComponent(inclusiveDateUpperBound("2016-12-12"));
    expect("2016-12-12T08:30:00Z" <= bound).toBe(true);
    expect("2016-12-12" <= bound).toBe(true);
    expect("2016-12-13" <= bound).toBe(false);
  });

  it("ends December on the 31st of its own year, never rolling into January", () => {
    expect(inclusiveDateUpperBound("2019-12")).toBe("2019-12-31T23%3A59%3A59Z");
    expect(inclusiveDateUpperBound("2019")).toBe("2019-12-31T23%3A59%3A59Z");
  });

  it.each(["2023-02-29", "2013-04-31", "2013-12-32", "2013-13", "2013-00", "2013-2", "Dec 2013", ""])(
    "returns %j as typed",
    (value) => {
      expect(inclusiveDateUpperBound(value)).toBe(value);
    },
  );
});

describe("instantDateLowerBound", () => {
  it.each([
    ["2013", "2013-01-01T00%3A00%3A00Z"],
    ["2013-12", "2013-12-01T00%3A00%3A00Z"],
    ["2024-02-29", "2024-02-29T00%3A00%3A00Z"],
  ])("starts %s at %s", (value, bound) => {
    expect(instantDateLowerBound(value)).toBe(bound);
  });

  it.each(["2023-02-29", "2013-13", "Dec 2013", ""])("returns %j as typed", (value) => {
    expect(instantDateLowerBound(value)).toBe(value);
  });
});
