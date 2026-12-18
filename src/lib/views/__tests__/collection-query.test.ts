import { validateRql } from "@/lib/data-api/rql";

import { collectionQuery } from "../collection-query";
import { taxonLineageFieldMap } from "../structural-rql";

const metadata = {
  sorts: ["epitope_id:asc", "epitope_id:desc"],
  facetFields: ["epitope_type", "taxon_id"],
};

describe("collectionQuery", () => {
  it("allows the unsorted default and every metadata sort", () => {
    const { options } = collectionQuery("epitope", metadata);

    expect(options).toEqual({
      defaultSort: "unsorted",
      sortAllowlist: ["unsorted", "epitope_id:asc", "epitope_id:desc"],
      friendlyFilters: ["epitope_type", "taxon_id"],
    });
  });

  it("puts the prefix before the facet fields once each, with the given extras", () => {
    const filterValues = { public: ["true", "false"] };
    const { options } = collectionQuery("epitope", metadata, {
      friendlyFilterPrefix: ["taxon_id", "public"],
      filterValues,
      legacyRqlFilter: true,
    });

    expect(options).toMatchObject({
      friendlyFilters: ["taxon_id", "public", "epitope_type"],
      filterValues,
      legacyRqlFilter: true,
    });
  });

  it("parses the URL state with its options", () => {
    const { parse } = collectionQuery("epitope", metadata);

    expect(
      parse({ epitope_type: "Linear", page: "2", sort: "epitope_id:asc" }),
    ).toMatchObject({
      filters: { epitope_type: ["Linear"] },
      page: 2,
      sort: "epitope_id:asc",
    });
    expect(parse({}).rql).toBe(undefined);
  });

  it("writes an explicit rql back in the canonical form of its resource", () => {
    const rql = "eq(epitope_type,Linear)";

    expect(collectionQuery("epitope", metadata).parse({ rql }).rql).toBe(
      validateRql("epitope", rql),
    );
  });

  it("rejects an rql the resource does not accept", () => {
    expect(() =>
      collectionQuery("epitope", metadata).parse({ rql: "sort(+epitope_id)" }),
    ).toThrow("Transport operator");
    expect(() =>
      collectionQuery("taxonomy", metadata).parse({
        rql: "eq(epitope_type,Linear)",
      }),
    ).toThrow();
  });

  it("remaps filters through the field map only when one is given", () => {
    const state = { filters: { taxon_id: ["2"] }, page: 1, sort: "unsorted" };

    expect(collectionQuery("epitope", metadata).structuralRql(state)).toBe(
      "eq(taxon_id,2)",
    );
    expect(
      collectionQuery("epitope", metadata, {
        fieldMap: taxonLineageFieldMap,
      }).structuralRql(state),
    ).toBe("eq(taxon_lineage_ids,2)");
  });
});
