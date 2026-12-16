import { describe, expect, it, vi } from "vitest";

import { maxFacetLimit } from "@/lib/data-api/types";
import { validateDataApiRequest } from "@/lib/data-api/validation";
import { validateRql } from "@/lib/data-api/rql";

import {
  fluOptionEnabled,
  fluOptionFacetLimit,
  fluOptionKeys,
  fluOptionRequest,
  fluOptionShown,
  fluOptionsFromBuckets,
  mapFluOptions,
  type FluOptionKey,
  type FluOptionList,
} from "../option-lists";
import { applyFluChange, fluFieldVisibility } from "../normalize";
import { defaultFluSearchState, type FluSearchState } from "../types";

function state(patch: Partial<FluSearchState> = {}): FluSearchState {
  return { ...defaultFluSearchState, ...patch };
}

/** The keys whose lists the form reads for `patch` applied to the default form. */
function shownKeys(patch: Partial<FluSearchState> = {}): FluOptionKey[] {
  const form = applyFluChange(defaultFluSearchState, patch);
  const visible = fluFieldVisibility(form);
  return fluOptionKeys.filter((key) => fluOptionShown(key, form, visible));
}

const fluLineage = "in(taxon_lineage_ids,(2955291,2955465,2955935,2955744))";

const genomeKeys = fluOptionKeys.filter((key) => key !== "gene" && key !== "product");

function rqlOf(key: FluOptionKey, patch: Partial<FluSearchState> = {}): string | undefined {
  return fluOptionRequest(key, state(patch)).request.rql;
}

describe("mapFluOptions", () => {
  it("gives every key the list read for that key, and no other", () => {
    const lists = mapFluOptions((key): FluOptionList => ({
      options: [{ value: key, count: 1 }],
      isLoading: false,
      error: null,
      retry: vi.fn(),
      retrying: false,
    }));

    expect(Object.keys(lists)).toEqual([...fluOptionKeys]);
    for (const key of fluOptionKeys) expect(lists[key].options).toEqual([{ value: key, count: 1 }]);
  });
});

describe("fluOptionRequest", () => {
  it("counts one field per list, a row at most, with room for the longest list", () => {
    expect(fluOptionRequest("season", state())).toEqual({
      resource: "genome",
      request: {
        rql: fluLineage,
        pageSize: 1,
        fields: ["genome_id"],
        facets: ["season"],
        facetLimit: fluOptionFacetLimit,
      },
    });
    expect(fluOptionFacetLimit).toBeLessThanOrEqual(maxFacetLimit);
    expect(fluOptionFacetLimit).toBeGreaterThan(3_400);
  });

  it("scopes the genome lists to the four influenza genera by lineage", () => {
    for (const key of ["geographicGroup", "season", "isolationSource", "passage"] as const)
      expect(rqlOf(key)).toBe(fluLineage);
  });

  it("scopes the State list to the United States, whatever the form holds", () => {
    const unitedStates = `and(${fluLineage},eq(isolation_country,USA))`;
    expect(fluOptionRequest("stateProvince", state()).request.facets).toEqual(["state_province"]);
    expect(rqlOf("stateProvince")).toBe(unitedStates);
    expect(
      rqlOf("stateProvince", {
        isolationCountry: ["USA", "Canada"],
        geographicGroup: "North America",
        hostGroup: "Avian",
      }),
    ).toBe(unitedStates);
  });

  it("scopes the subtype and clade lists to influenza A, and the B subtypes to influenza B", () => {
    for (const key of [
      "fullSubtype",
      "h1CladeGlobal",
      "h1CladeUs",
      "h3Clade",
      "h5Clade",
      "subclade",
    ] as const)
      expect(rqlOf(key)).toBe("eq(taxon_lineage_ids,2955291)");
    expect(rqlOf("fluBSubtype")).toBe("eq(taxon_lineage_ids,2955465)");
    expect(fluOptionRequest("fullSubtype", state()).request.facets).toEqual(["subtype"]);
    expect(fluOptionRequest("fluBSubtype", state()).request.facets).toEqual(["subtype"]);
  });

  it("asks the host list for host_common_name, scoped by the host group", () => {
    expect(fluOptionRequest("hostName", state()).request.facets).toEqual(["host_common_name"]);
    expect(rqlOf("hostName")).toBe(fluLineage);
    expect(rqlOf("hostName", { hostGroup: "Avian" })).toBe(
      `and(${fluLineage},eq(host_group,Avian))`,
    );
    expect(rqlOf("hostName", { hostGroup: "  " })).toBe(fluLineage);
  });

  it("encodes a host group the way the search's own clause does", () => {
    expect(rqlOf("hostName", { hostGroup: "Non-human Mammal" })).toBe(
      `and(${fluLineage},eq(host_group,Non-human%20Mammal))`,
    );
  });

  it("scopes the country list by the continent", () => {
    expect(rqlOf("isolationCountry")).toBe(fluLineage);
    expect(rqlOf("isolationCountry", { geographicGroup: "North America" })).toBe(
      `and(${fluLineage},eq(geographic_group,North%20America))`,
    );
  });

  it("re-scopes only the host list by host group and only the country list by continent", () => {
    const base = state();
    const moved = state({ hostGroup: "Human", geographicGroup: "Asia" });

    for (const key of fluOptionKeys) {
      const same = JSON.stringify(fluOptionRequest(key, base)) === JSON.stringify(fluOptionRequest(key, moved));
      expect(same, key).toBe(key !== "hostName" && key !== "isolationCountry");
    }
  });

  it("does not follow the selected virus types, or any other field", () => {
    const base = state();
    const moved = state({
      virusTypes: ["B", "C"],
      season: "24-25",
      hostName: ["Chicken"],
      isolationCountry: ["USA"],
      fullSubtype: ["H5N1"],
      stateProvince: "Texas",
    });

    for (const key of fluOptionKeys)
      expect(fluOptionRequest(key, moved), key).toEqual(fluOptionRequest(key, base));
  });

  it("reads gene and product from the CDS and mature-peptide features of influenza taxa", () => {
    for (const key of ["gene", "product"] as const) {
      const { resource, request } = fluOptionRequest(key, state({ dataType: "protein" }));
      expect(resource).toBe("genome_feature");
      expect(request.fields).toEqual(["feature_id"]);
      expect(request.facets).toEqual([key]);
      expect(request.rql).toBe(
        "and(in(taxon_id,(11320,2955291,11520,2955465,11552,2955935,2955744)),in(feature_type,(CDS,mat_peptide)))",
      );
    }
  });

  it("builds requests the data gateway accepts, scope and facet field alike", () => {
    const scoped = state({
      dataType: "protein",
      hostGroup: "Non-human Mammal",
      geographicGroup: "North America",
    });
    for (const key of fluOptionKeys) {
      const { resource, request } = fluOptionRequest(key, scoped);
      expect(() => validateDataApiRequest(resource, { operation: "collection", ...request }), key).not.toThrow();
      expect(() => validateRql(resource, request.rql ?? ""), key).not.toThrow();
    }
  });
});

describe("fluOptionEnabled", () => {
  it("reads gene and product only for a protein search", () => {
    for (const dataType of ["genome", "segment"] as const) {
      expect(fluOptionEnabled("gene", state({ dataType }))).toBe(false);
      expect(fluOptionEnabled("product", state({ dataType }))).toBe(false);
    }
    expect(fluOptionEnabled("gene", state({ dataType: "protein" }))).toBe(true);
    expect(fluOptionEnabled("product", state({ dataType: "protein" }))).toBe(true);
  });

  it("reads every genome list whatever the data type", () => {
    for (const key of genomeKeys)
      for (const dataType of ["genome", "protein"] as const)
        expect(fluOptionEnabled(key, state({ dataType })), key).toBe(true);
  });
});

describe("fluOptionShown", () => {
  it("reads the lists the default form shows, and none of the hidden ones", () => {
    expect(shownKeys()).toEqual([
      "fullSubtype",
      "geographicGroup",
      "isolationCountry",
      "hostName",
      "season",
      "h1CladeGlobal",
      "h1CladeUs",
      "h3Clade",
      "h5Clade",
      "subclade",
    ]);
  });

  it("reads the influenza B subtypes only while influenza B is selected", () => {
    expect(shownKeys()).not.toContain("fluBSubtype");
    expect(shownKeys({ virusTypes: ["A", "B"] })).toContain("fluBSubtype");
    expect(shownKeys({ virusTypes: ["B"] })).toContain("fluBSubtype");
  });

  it("reads the influenza A subtype and clade lists only while influenza A is selected", () => {
    const fluALists = ["fullSubtype", "h1CladeGlobal", "h1CladeUs", "h3Clade", "h5Clade", "subclade"];
    for (const key of fluALists) expect(shownKeys({ virusTypes: ["C"] }), key).not.toContain(key);
    for (const key of fluALists) expect(shownKeys({ virusTypes: ["A", "C"] }), key).toContain(key);
  });

  it("reads only the clade lists the H restriction leaves shown", () => {
    const keys = shownKeys({ fullSubtype: ["H5N1"] });
    expect(keys).toEqual(expect.arrayContaining(["h5Clade", "subclade"]));
    expect(keys).not.toContain("h1CladeGlobal");
    expect(keys).not.toContain("h1CladeUs");
    expect(keys).not.toContain("h3Clade");
  });

  it("reads the State list only while the State select is shown, which takes the United States", () => {
    expect(shownKeys()).not.toContain("stateProvince");
    expect(shownKeys({ geographicGroup: "North America" })).not.toContain("stateProvince");
    expect(shownKeys({ isolationCountry: ["Canada"] })).not.toContain("stateProvince");
    expect(shownKeys({ geographicGroup: "Europe", isolationCountry: ["USA"] })).not.toContain("stateProvince");
    expect(shownKeys({ isolationCountry: ["USA"] })).toContain("stateProvince");
    expect(shownKeys({ geographicGroup: "North America", isolationCountry: ["USA"] })).toContain("stateProvince");
  });

  it("reads the source and passage lists only while the advanced options are open", () => {
    for (const key of ["isolationSource", "passage"] as const) {
      expect(shownKeys(), key).not.toContain(key);
      expect(shownKeys({ showAdvanced: true }), key).toContain(key);
    }
  });

  it("reads gene and product only for a protein search", () => {
    expect(shownKeys()).not.toContain("gene");
    expect(shownKeys({ dataType: "protein" })).toEqual(expect.arrayContaining(["gene", "product"]));
  });
});

describe("fluOptionsFromBuckets", () => {
  it("cleans, sorts and keeps the counts", () => {
    expect(
      fluOptionsFromBuckets("season", [
        { value: "24-25", count: 27_751 },
        { value: "", count: 3 },
        { value: "09-10", count: 4_653 },
      ]),
    ).toEqual([
      { value: "09-10", count: 4_653 },
      { value: "24-25", count: 27_751 },
    ]);
  });

  it("filters the full-subtype list to subtypes and leaves the influenza B list whole", () => {
    const buckets = [
      { value: "H3N2", count: 119_795 },
      { value: "mixed", count: 2_347 },
      { value: "Mixed", count: 532 },
      { value: "H5N1", count: 35_430 },
      { value: "H050", count: 1 },
      { value: "N1", count: 271 },
      { value: "2", count: 159 },
    ];

    expect(fluOptionsFromBuckets("fullSubtype", buckets).map((option) => option.value)).toEqual([
      "H3N2",
      "H5N1",
    ]);
    expect(
      fluOptionsFromBuckets("fluBSubtype", [
        { value: "Yamagata", count: 60 },
        { value: "B", count: 7_982 },
        { value: "Victoria", count: 68 },
      ]).map((option) => option.value),
    ).toEqual(["B", "Victoria", "Yamagata"]);
  });

  it("does not hide Not Available in a clade list", () => {
    expect(
      fluOptionsFromBuckets("h3Clade", [
        { value: "K", count: 5_792 },
        { value: "Not Available", count: 3_842 },
      ]).map((option) => option.value),
    ).toEqual(["K", "Not Available"]);
  });

  it("shows the country list's USA as United States and keeps USA as the value", () => {
    const options = fluOptionsFromBuckets("isolationCountry", [
      { value: "USA", count: 218_100 },
      { value: "United Kingdom", count: 3_001 },
      { value: "China", count: 27_947 },
      { value: "Uruguay", count: 20 },
    ]);

    expect(options).toEqual([
      { value: "China", count: 27_947 },
      { value: "United Kingdom", count: 3_001 },
      { value: "USA", count: 218_100, label: "United States", keywords: ["USA", "US", "America"] },
      { value: "Uruguay", count: 20 },
    ]);
  });

  it("renames USA in the country list only: no other list labels a value", () => {
    const buckets = [
      { value: "USA", count: 12 },
      { value: "H3N2", count: 3 },
    ];

    for (const key of fluOptionKeys.filter((candidate) => candidate !== "isolationCountry")) {
      expect(fluOptionsFromBuckets(key, buckets).filter((option) => "label" in option || "keywords" in option)).toEqual(
        [],
      );
    }
  });

  it("reads a missing facet as an empty list and a number or boolean bucket as text", () => {
    expect(fluOptionsFromBuckets("passage", undefined)).toEqual([]);
    expect(
      fluOptionsFromBuckets("h5Clade", [
        { value: 2, count: 4 },
        { value: 1, count: 9 },
        { value: true, count: 1 },
      ]),
    ).toEqual([
      { value: "1", count: 9 },
      { value: "2", count: 4 },
      { value: "true", count: 1 },
    ]);
  });
});
