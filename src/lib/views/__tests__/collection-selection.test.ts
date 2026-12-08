import { maxFastaIds } from "@/lib/data-api/fasta";
import { maxRqlInValues } from "@/lib/data-api/rql";
import {
  idsFromRows,
  selectionFastaMaxIds,
  isOpenableListHref,
  selectionGroupMaxIds,
  selectionGroupMaxRows,
  selectionListMaxIds,
  selectionListMaxUrlLength,
  selectionServicesMaxIds,
} from "../collection-selection";

describe("idsFromRows", () => {
  it("collects scalar Genome IDs from Genome rows", () => {
    expect(
      idsFromRows(
        [{ genome_id: "83332.12" }, { genome_id: 11320 }],
        "genome_id",
      ),
    ).toEqual(["83332.12", "11320"]);
  });

  it("flattens and de-duplicates multi-valued fields", () => {
    expect(
      idsFromRows(
        [
          { genome_ids: ["11320.1", "11320.2"] },
          { genome_ids: ["11320.2", " 11320.3 "] },
        ],
        "genome_ids",
      ),
    ).toEqual(["11320.1", "11320.2", "11320.3"]);
  });

  it("pools both Interaction interactor columns in row order", () => {
    expect(
      idsFromRows(
        [
          { feature_id_a: "feature-a1", feature_id_b: "feature-b1" },
          { feature_id_a: "feature-a2", feature_id_b: "feature-a1" },
        ],
        ["feature_id_a", "feature_id_b"],
      ),
    ).toEqual(["feature-a1", "feature-b1", "feature-a2"]);
  });

  it("skips rows missing the field and non-scalar entries", () => {
    expect(
      idsFromRows(
        [{}, { genome_id: null }, { genome_id: "" }, { genome_id: {} }],
        "genome_id",
      ),
    ).toEqual([]);
  });
});

describe("selection ID ceilings", () => {
  it("keeps the services ceiling within the list ceiling, and both within the Data API in(...) limit", () => {
    expect(selectionServicesMaxIds).toBeGreaterThan(0);
    expect(selectionServicesMaxIds).toBeLessThanOrEqual(selectionListMaxIds);
    expect(selectionListMaxIds).toBeLessThanOrEqual(maxRqlInValues);
    expect(selectionGroupMaxIds).toBe(selectionGroupMaxRows);
  });

  it("caps the FASTA viewer at one FASTA request's worth of ids", () => {
    expect(selectionFastaMaxIds).toBe(maxFastaIds);
  });
});

describe("isOpenableListHref", () => {
  it("rejects a missing link", () => {
    expect(isOpenableListHref(null)).toBe(false);
    expect(isOpenableListHref("")).toBe(false);
  });

  it("opens a link up to the URL-length bound and no further", () => {
    expect(isOpenableListHref("x".repeat(selectionListMaxUrlLength))).toBe(true);
    expect(isOpenableListHref("x".repeat(selectionListMaxUrlLength + 1))).toBe(
      false,
    );
  });
});
