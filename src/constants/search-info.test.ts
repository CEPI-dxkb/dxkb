import {
  allTermSearchTypes,
  searchDescriptors,
  searchHref,
  searchTypeForLocation,
} from "./search-info";

describe("search descriptors", () => {
  it("searches only types with a DXKB list view on the all-data-types page", () => {
    expect(allTermSearchTypes.map((descriptor) => descriptor.id)).toEqual([
      "taxonomy",
      "genome",
      "strain",
      "genome_feature",
      "protein_feature",
      "epitope",
      "protein_structure",
      "surveillance",
      "serology",
      "experiment",
    ]);
    for (const descriptor of allTermSearchTypes)
      expect(descriptor.route.status, descriptor.id).toBe("canonical");
  });

  it("resolves every canonical search destination back to its search type", () => {
    for (const descriptor of searchDescriptors) {
      if (descriptor.route.status !== "canonical") continue;
      const href = new URL(searchHref(descriptor, "sync test"), "https://example.test");
      expect(
        searchTypeForLocation(href.pathname, href.searchParams),
        descriptor.id,
      ).toBe(descriptor.id);
    }
  });

  it.each([
    {
      name: "Taxa",
      id: "taxonomy",
      term: "Influenza A",
      href: "/taxonomy?keyword=Influenza+A",
      location: { pathname: "/taxonomy", keyword: "Influenza A" },
    },
    {
      name: "Feature",
      id: "genome_feature",
      term: "DNA kinase",
      href: "/feature?keyword=DNA+kinase",
    },
    {
      name: "Protein",
      id: "protein",
      term: "DNA kinase",
      href: "/feature?keyword=DNA+kinase&filter=protein",
    },
  ])(
    "routes $name searches to the canonical collection state",
    ({ id, term, href, location }) => {
      const descriptor = searchDescriptors.find((item) => item.id === id);
      expect(descriptor && searchHref(descriptor, term)).toBe(href);
      if (location) {
        expect(
          searchTypeForLocation(
            location.pathname,
            new URLSearchParams({ keyword: location.keyword }),
          ),
        ).toBe(id);
      }
    },
  );

  it("writes a canonical search's keyword as legacy's search box reads it", () => {
    // A list reads ?keyword= as written; legacy quotes id-like words (unquoted "Rv0001" matches 341,272 features, quoted 4) and reads `or` as Solr's OR.
    const feature = searchDescriptors.find((item) => item.id === "genome_feature");
    const everything = searchDescriptors.find((item) => item.id === "everything");
    expect(feature && searchHref(feature, "Rv0001")).toBe(
      "/feature?keyword=%22Rv0001%22",
    );
    expect(feature && searchHref(feature, "dnaK or dnaJ")).toBe(
      "/feature?keyword=dnaK+OR+dnaJ",
    );
    expect(everything && searchHref(everything, "Rv0001")).toBe(
      "/search?type=everything&q=Rv0001",
    );
  });
});
