import {
  toSearchParamsRecord,
  unionCollectionManagedParamNames,
  type CollectionStateOptions,
} from "@/lib/views/collection-state";
import { organismTabCollectionOptions } from "../organism-tab-collection-options";
import { deleteManagedParams, managedParamsFor } from "../managed-params";

function options(
  overrides: Partial<CollectionStateOptions>,
): CollectionStateOptions {
  return { defaultSort: "unsorted", sortAllowlist: ["unsorted"], ...overrides };
}

function cleared(query: string, managed: Parameters<typeof deleteManagedParams>[1]) {
  const params = new URLSearchParams(query);
  deleteManagedParams(params, managed);
  return params.toString();
}

describe("managedParamsFor", () => {
  it("is the flat union of every options object's friendly filters, each name once, and holds nothing else", () => {
    expect(
      managedParamsFor([
        options({ friendlyFilters: ["taxon_id", "strain"] }),
        options({}),
        options({ friendlyFilters: ["strain", "host_group"] }),
      ]),
    ).toEqual({
      friendlyFilters: ["taxon_id", "strain", "host_group"],
      legacyRqlFilter: false,
    });
  });

  it("flags the legacy rql filter when any options object reads it", () => {
    expect(
      managedParamsFor([
        options({ friendlyFilters: ["strain"] }),
        options({ legacyRqlFilter: true }),
      ]).legacyRqlFilter,
    ).toBe(true);
  });

  it("survives the server-to-client boundary: plain strings and a boolean only", () => {
    const managed = managedParamsFor(organismTabCollectionOptions);
    expect(managed.friendlyFilters.length).toBeGreaterThan(0);
    expect(structuredClone(managed)).toEqual(managed);
    expect(JSON.parse(JSON.stringify(managed))).toEqual(managed);
  });
});

describe("deleteManagedParams", () => {
  const managed = { friendlyFilters: ["strain", "host_group"], legacyRqlFilter: false };

  it("deletes the shared collection params and the named friendly filters, and keeps the rest", () => {
    expect(
      cleared(
        "keyword=a&refine=b&rql=eq(c,d)&page=2&sort=x:desc&strain=H5N1&host_group=Human&host_group=Swine&open=235&utm_source=email",
        managed,
      ),
    ).toBe("open=235&utm_source=email");
  });

  it("keeps a param that is not in the list", () => {
    expect(cleared("taxon_id=2&strain=H5N1", managed)).toBe("taxon_id=2");
  });

  it("deletes a legacy filter=<rql> only when the flag is set, there is no rql, and the value is an expression", () => {
    const legacy = { friendlyFilters: [], legacyRqlFilter: true };
    expect(cleared("filter=eq(genome_id,1)&utm_source=email", legacy)).toBe(
      "utm_source=email",
    );
    expect(cleared("filter=eq(genome_id,1)", managed)).toBe(
      "filter=eq%28genome_id%2C1%29",
    );
    // Not an rql expression: a plain `filter` value belongs to nobody here.
    expect(cleared("filter=plain", legacy)).toBe("filter=plain");
    // An empty rql counts as none, as `parseCollectionState` reads it.
    expect(cleared("filter=eq(genome_id,1)&rql=", legacy)).toBe("");
  });

  it("reads a repeated filter by its first value, like the collection state", () => {
    const legacy = { friendlyFilters: [], legacyRqlFilter: true };
    expect(cleared("filter=eq(a,b)&filter=plain", legacy)).toBe("");
    expect(cleared("filter=plain&filter=eq(a,b)", legacy)).toBe(
      "filter=plain&filter=eq%28a%2Cb%29",
    );
  });
});

describe("the organism tabs' managed params", () => {
  const managed = managedParamsFor(organismTabCollectionOptions);
  const sampleFilters = managed.friendlyFilters
    .map((name, index) => `${name}=sample${String(index)}`)
    .join("&");

  // What a tab switch deleted when it read every tab's options object itself.
  function clearedByTheOptions(query: string): string {
    const params = new URLSearchParams(query);
    for (const name of unionCollectionManagedParamNames(
      toSearchParamsRecord(params),
      organismTabCollectionOptions,
    )) {
      params.delete(name);
    }
    return params.toString();
  }

  it.each([
    ["no params", ""],
    ["unrelated params only", "open=235&utm_source=email"],
    ["the shared params", "keyword=a&refine=b&rql=eq(c,d)&page=3&sort=x:desc&utm_source=email"],
    ["every friendly filter", `${sampleFilters}&utm_source=email`],
    ["a legacy filter expression", "filter=eq(genome_id,1)&utm_source=email"],
    ["a legacy filter beside an rql", "filter=eq(genome_id,1)&rql=eq(a,b)"],
    ["a plain filter", "filter=plain&utm_source=email"],
    ["a repeated filter", "filter=plain&filter=eq(a,b)&utm_source=email"],
    ["an empty rql beside a legacy filter", "filter=eq(a,b)&rql=&utm_source=email"],
    ["a repeated friendly filter", "strain=H5N1&strain=H3N2&utm_source=email"],
  ])("clears what the options objects clear: %s", (_label, query) => {
    expect(cleared(query, managed)).toBe(clearedByTheOptions(query));
  });
});
