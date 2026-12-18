import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdvancedSearchForm } from "../advanced-search-form";
import { advancedSearchSpecs } from "../advanced-search-specs";

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

function pushedHref(): string {
  expect(mockPush).toHaveBeenCalledTimes(1);
  return mockPush.mock.calls[0]?.[0] as string;
}

function renderSearch(typeId: string) {
  const spec = advancedSearchSpecs[typeId];
  if (!spec) throw new Error(`No ${typeId} search spec`);
  render(<AdvancedSearchForm spec={spec} />);
}

beforeEach(() => {
  mockPush.mockClear();
});

const listForms: readonly [string, string, string, string, string][] = [
  ["strain", "strain", "/strain", "Geographic Group", "eq(geographic_group,Asia)"],
  ["surveillance", "surveillance", "/surveillance", "Geographic Group", "eq(geographic_group,Asia)"],
  ["serology", "serology", "/serology", "Geographic Group", "eq(geographic_group,Asia)"],
  ["epitope", "epitope", "/epitope", "Epitope ID", "eq(epitope_id,Asia)"],
  ["experiment", "experiment", "/experiment", "Experiment ID", "eq(exp_id,Asia)"],
  ["protein structure", "protein_structure", "/protein-structure", "PDB ID", "eq(pdb_id,Asia)"],
  ["taxa", "taxonomy", "/taxonomy", "Taxon Name", "eq(taxon_name,Asia)"],
  ["domains", "protein_feature", "/domains-and-motifs", "Source", "eq(source,Asia)"],
];

describe.each(listForms)("%s search", (_name, typeId, path, label, clause) => {
  it("opens its list with a readable rql and the keyword beside it", async () => {
    const user = userEvent.setup();
    renderSearch(typeId);

    await user.type(screen.getByLabelText("Keyword"), " H7N9 flu ");
    await user.type(screen.getByLabelText(label), "Asia");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe(`${path}?rql=${clause}&keyword=H7N9+flu`);
  });

  it("opens the bare list for an empty search", async () => {
    const user = userEvent.setup();
    renderSearch(typeId);

    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(mockPush).toHaveBeenCalledExactlyOnceWith(path);
  });
});

describe.each(["strain", "surveillance", "serology"])("%s collection year", (name) => {
  it("keeps both endpoints of a range, even when its bounds are equal", async () => {
    const user = userEvent.setup();
    renderSearch(name);

    await user.type(screen.getAllByLabelText("From")[0], "2013");
    await user.type(screen.getAllByLabelText("To")[0], "2013");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe(
      `/${name}?rql=and(ge(collection_year,2013),le(collection_year,2013))`,
    );
  });

  it("bounds a range from one side when only one end is given", async () => {
    const user = userEvent.setup();
    renderSearch(name);

    await user.type(screen.getAllByLabelText("From")[0], "2010");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe(`/${name}?rql=ge(collection_year,2010)`);
  });
});

describe("Serology search collection date", () => {
  it("ANDs the year and date ranges, each with its endpoints", async () => {
    const user = userEvent.setup();
    renderSearch("serology");

    const [yearFrom, dateFrom] = screen.getAllByLabelText("From");
    const [yearTo, dateTo] = screen.getAllByLabelText("To");
    await user.type(yearFrom, "2010");
    await user.type(yearTo, "2012");
    await user.type(dateFrom, "2011-03");
    await user.type(dateTo, "2011-03");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe(
      "/serology?rql=and(and(ge(collection_year,2010),le(collection_year,2012)),and(ge(collection_date,2011-03-01T00%253A00%253A00Z),le(collection_date,2011-03-31T23%253A59%253A59Z)))",
    );
  });

  it.each([
    ["a year", "2011", "ge(collection_date,2011-01-01T00%253A00%253A00Z)"],
    ["a month", "2011-03", "ge(collection_date,2011-03-01T00%253A00%253A00Z)"],
    ["a full date", "2011-03-15", "ge(collection_date,2011-03-15T00%253A00%253A00Z)"],
  ])("starts a From date given as %s at the first second of its period", async (_name, typed, clause) => {
    const user = userEvent.setup();
    renderSearch("serology");

    const [, dateFrom] = screen.getAllByLabelText("From");
    await user.type(dateFrom, typed);
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe(`/serology?rql=${clause}`);
  });

  it("ends a full To date at the last second of that day", async () => {
    const user = userEvent.setup();
    renderSearch("serology");

    const [, dateTo] = screen.getAllByLabelText("To");
    await user.type(dateTo, "2011-03-15");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe("/serology?rql=le(collection_date,2011-03-15T23%253A59%253A59Z)");
  });
});

describe("Epitope search assay results", () => {
  it("matches either of two picked results", async () => {
    const user = userEvent.setup();
    renderSearch("epitope");

    await user.click(screen.getByRole("checkbox", { name: "Positive" }));
    await user.click(screen.getByRole("checkbox", { name: "Negative" }));
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe(
      "/epitope?rql=or(eq(assay_results,Positive),eq(assay_results,Negative))",
    );
  });

  it("writes one picked result as a bare clause", async () => {
    const user = userEvent.setup();
    renderSearch("epitope");

    await user.click(screen.getByRole("checkbox", { name: "Positive" }));
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(pushedHref()).toBe("/epitope?rql=eq(assay_results,Positive)");
  });
});
