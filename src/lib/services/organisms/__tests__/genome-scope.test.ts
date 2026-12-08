import {
  genomeLinkedScopeClauses,
  nonDeprecatedGenomeClause,
} from "@/lib/services/organisms/genome-scope";

describe("genomeLinkedScopeClauses", () => {
  it("still joins when a positive clause sits beside the exclusion", () => {
    const fieldRql = `and(${nonDeprecatedGenomeClause},eq(family,Enterobacteriaceae))`;
    expect(
      genomeLinkedScopeClauses({ fieldRql, keywordRql: "keyword(coli)" }),
    ).toEqual([`genome(${fieldRql})`, "keyword(coli)"]);
  });
});
