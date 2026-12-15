import { getCuratedLists } from "@/lib/taxon-view/curated-lists";

import { resolveSfvtTaxonId } from "@/components/organisms/taxon-views/sfvt";

// Taxa in sfvtTaxonIds self-map; sfvtTaxonIdRemap holds only explicit overrides
// where the landing taxon id differs from the feature taxon id.
describe("sfvt taxon-id remap", () => {
  it("self-maps a curated taxon with no explicit remap entry", () => {
    const sfvtTaxonIds = new Set([12637]);
    expect(resolveSfvtTaxonId([12637], sfvtTaxonIds)).toBe(12637);
  });

  it("resolves a taxon via any ancestor in its lineage", () => {
    // 2955291 is the remapped cohort; 999 and 888 are not curated.
    const sfvtTaxonIds = new Set([2955291]);
    expect(resolveSfvtTaxonId([999, 2955291], sfvtTaxonIds)).toBe(11320);
    expect(resolveSfvtTaxonId([999, 888], sfvtTaxonIds)).toBeNull();
  });

  it("takes the first curated ancestor in lineage order", () => {
    const sfvtTaxonIds = new Set([12637, 2955291]);
    expect(resolveSfvtTaxonId([999, 12637, 2955291], sfvtTaxonIds)).toBe(12637);
    expect(resolveSfvtTaxonId([2955291, 12637], sfvtTaxonIds)).toBe(11320);
  });

  it("remaps the Influenza A landing taxon to the species id", () => {
    const { sfvtTaxonIds } = getCuratedLists();
    expect(resolveSfvtTaxonId([2955291], sfvtTaxonIds)).toBe(11320);
  });

  it("does not remap a taxon removed from the curated set", () => {
    expect(resolveSfvtTaxonId([2955291], new Set([12637]))).toBeNull();
  });
});
