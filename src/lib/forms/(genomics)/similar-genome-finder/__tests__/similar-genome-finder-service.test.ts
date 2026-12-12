import type { ServiceFormApi } from "@/lib/services/service-definition";

import {
  defaultSimilarGenomeFinderFormValues,
  type SimilarGenomeFinderFormData,
} from "../similar-genome-finder-form-schema";
import { similarGenomeFinderService } from "../similar-genome-finder-service";

function rerun(rerunData: Record<string, unknown>) {
  const values = new Map<string, unknown>();
  const form: ServiceFormApi<SimilarGenomeFinderFormData> = {
    getFieldValue: (field) => defaultSimilarGenomeFinderFormValues[field],
    setFieldValue: (field, value) => {
      values.set(field, value);
    },
  };
  similarGenomeFinderService.rerun?.onApply?.(rerunData, form, []);
  return values;
}

describe("similarGenomeFinderService rerun", () => {
  it("restores the search limits, organism flags and scope", () => {
    const values = rerun({
      max_hits: 50,
      max_pvalue: 0.01,
      max_distance: 0.2,
      include_bacterial: "false",
      include_viral: "true",
      scope: "all",
    });
    expect(Object.fromEntries(values)).toEqual({
      max_hits: 50,
      max_pvalue: 0.01,
      max_distance: 0.2,
      include_bacterial: false,
      include_viral: true,
      scope: "all",
    });
  });

  it("reads numeric 1 and 0 organism flags", () => {
    const values = rerun({ include_bacterial: 1, include_viral: 0 });
    expect(values.get("include_bacterial")).toBe(true);
    expect(values.get("include_viral")).toBe(false);
  });

  it("ignores values of the wrong type and unknown scopes", () => {
    expect(
      rerun({ max_hits: "50", max_pvalue: null, scope: "everything" }).size,
    ).toBe(0);
  });
});
