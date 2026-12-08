import { genomeGroupHref } from "@/lib/genome-view/genome-group-href";
import { maxRqlInValues } from "@/lib/data-api/rql";
import { genomesHrefFromIds } from "@/lib/views/hrefs";

describe("genomeGroupHref", () => {
  it("opens the Genome list table scoped to the group's ids", () => {
    expect(genomeGroupHref(["29461.10", "1218315.3"])).toEqual({
      ok: true,
      href: "/genome?rql=in(genome_id,(29461.10,1218315.3))",
    });
  });

  it("drops blank and duplicate ids", () => {
    expect(genomeGroupHref(["1.1", "", "1.1", "2.2"])).toEqual({
      ok: true,
      href: "/genome?rql=in(genome_id,(1.1,2.2))",
    });
  });

  it("reports an empty group instead of building a link", () => {
    expect(genomeGroupHref([])).toEqual({
      ok: false,
      message: "This genome group has no genomes.",
    });
  });

  it("reports a group larger than the list's in() limit", () => {
    const ids = Array.from(
      { length: maxRqlInValues + 1 },
      (_, i) => `${String(i)}.1`,
    );
    const result = genomeGroupHref(ids);
    expect(result.ok).toBe(false);
    expect(result).toEqual(
      expect.objectContaining({
        message: expect.stringContaining(
          `up to ${maxRqlInValues.toLocaleString()}`,
        ) as unknown as string,
      }),
    );
  });

  it("reports a group whose ids make a link too long to open safely", () => {
    const ids = Array.from(
      { length: 100 },
      (_, index) => `${String(index)}.${"x".repeat(90)}`,
    );
    expect(genomeGroupHref(ids)).toEqual({
      ok: false,
      message:
        "This genome group has too many genome IDs to open safely; the link would be too long.",
    });
  });

  it("builds the same link as the table-selection builder", () => {
    const ids = ["511145.12", "83332.1", "1:2.3"];
    expect(genomeGroupHref(ids)).toEqual({
      ok: true,
      href: genomesHrefFromIds(ids),
    });
  });
});
