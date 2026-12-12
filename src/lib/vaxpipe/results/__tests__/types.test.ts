import {
  variantOptions,
  variantValues,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

import { branchLabels, branchOrder } from "../types";

describe("branch definitions", () => {
  it("list the same branch ids, in the same order, as the service form", () => {
    expect([...branchOrder]).toEqual([...variantValues]);
  });

  it("use the labels the service form shows", () => {
    for (const option of variantOptions) {
      expect(branchLabels[option.value]).toBe(option.label);
    }
    expect(Object.keys(branchLabels).sort()).toEqual([...branchOrder].sort());
  });
});

