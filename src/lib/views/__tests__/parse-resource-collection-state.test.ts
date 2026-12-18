import { validateRql } from "@/lib/data-api/rql";

import type { CollectionStateOptions } from "../collection-state";
import { parseResourceCollectionState } from "../parse-resource-collection-state";

const options: CollectionStateOptions = {
  defaultSort: "unsorted",
  sortAllowlist: ["unsorted", "epitope_id:asc"],
  friendlyFilters: ["epitope_type"],
};

describe("parseResourceCollectionState", () => {
  it("parses the URL state with the given options", () => {
    expect(
      parseResourceCollectionState(
        "epitope",
        { epitope_type: "Linear", page: "2", sort: "epitope_id:asc" },
        options,
      ),
    ).toMatchObject({
      filters: { epitope_type: ["Linear"] },
      page: 2,
      sort: "epitope_id:asc",
    });
  });

  it("leaves a state without an rql unvalidated", () => {
    expect(parseResourceCollectionState("epitope", {}, options).rql).toBe(
      undefined,
    );
  });

  it("writes an explicit rql back in the canonical form of its resource", () => {
    const rql = "eq(epitope_type,Linear)";
    const state = parseResourceCollectionState("epitope", { rql }, options);

    expect(state.rql).toBe(validateRql("epitope", rql));
  });

  it("rejects an rql the resource does not accept", () => {
    expect(() =>
      parseResourceCollectionState("epitope", { rql: "sort(+epitope_id)" }, options),
    ).toThrow("Transport operator");
    expect(() =>
      parseResourceCollectionState("taxonomy", { rql: "eq(epitope_type,Linear)" }, options),
    ).toThrow();
  });
});
