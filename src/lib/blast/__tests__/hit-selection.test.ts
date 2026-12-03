import {
  blastActionRows,
  featureActionBlockedReason,
  hasUnresolvedFeatures,
  selectedFeatureIds,
  type BlastSelectableRow,
} from "../hit-selection";
import { indexHitDetails } from "../hit-details";
import { parseBlastOutput } from "../parse-blast-output";
import type { BlastHit } from "../types";

import metadataEmpty from "./fixtures/blast-out.metadata.empty.json";
// e2e reads this fixture too (`e2e/fixtures/overrides/jobs.ts` serves it and hard-codes values from it): change both together.
import sample from "./fixtures/blast-out.sample.json";

const sampleHits = parseBlastOutput(sample, metadataEmpty).hits;

/** A Data API `genome_feature` row for a subject, as the lookup reads it. */
function featureRow(hit: BlastHit): Record<string, unknown> {
  return {
    patric_id: hit.subjectId,
    feature_id: `PATRIC.${hit.subjectId.slice("fig|".length)}`,
    genome_id: hit.genomeId,
    genome_name: "Escherichia coli K-12",
    product: "DNA polymerase III subunit beta",
  };
}

/** A table row for a hit, with the feature id the lookup found (null when it found none). */
function rowFor(
  hit: BlastHit,
  details: ReturnType<typeof indexHitDetails>,
  extra: Record<string, unknown> = {},
): BlastSelectableRow {
  return {
    key: hit.key,
    queryId: hit.queryId,
    subjectId: hit.subjectId,
    isFeatureId: hit.isFeatureId,
    genomeId: hit.genomeId,
    featureId: details.get(hit.subjectId)?.featureId ?? null,
    ...extra,
  };
}

function hitOf(subjectId: string, queryId = "q1"): BlastHit {
  return {
    ...sampleHits[0],
    key: `${queryId}\t${subjectId}`,
    queryId,
    subjectId,
    genomeId: subjectId.startsWith("fig|")
      ? (subjectId.slice("fig|".length).match(/^\d+\.\d+/)?.[0] ?? null)
      : null,
    isFeatureId: subjectId.startsWith("fig|"),
  };
}

/** `count` rows with distinct subjects and distinct feature ids. */
function distinctRows(count: number): BlastSelectableRow[] {
  const hits = Array.from({ length: count }, (_, index) =>
    hitOf(`fig|1033744.3.peg.${String(index + 1)}`),
  );
  const details = indexHitDetails(hits.map(featureRow));
  return hits.map((hit) => rowFor(hit, details));
}

describe("selectedFeatureIds", () => {
  it("gives one feature id per subject of the real sample, in table order", () => {
    const details = indexHitDetails(sampleHits.map(featureRow));
    const rows = sampleHits.map((hit) => rowFor(hit, details));

    expect(selectedFeatureIds(rows)).toEqual(
      sampleHits.map((hit) => `PATRIC.${hit.subjectId.slice("fig|".length)}`),
    );
  });

  it("counts a subject that two queries hit once", () => {
    const [first] = sampleHits;
    const second = hitOf(first.subjectId, "another-query");
    const details = indexHitDetails([featureRow(first)]);

    const ids = selectedFeatureIds([
      rowFor(first, details),
      rowFor(second, details),
    ]);

    expect(ids).toEqual([`PATRIC.${first.subjectId.slice("fig|".length)}`]);
  });

  it("counts two subjects that resolve to the same feature once", () => {
    const first = hitOf("fig|1.1.peg.1");
    const second = hitOf("fig|1.1.peg.2");
    const details = indexHitDetails([
      { patric_id: first.subjectId, feature_id: "same-feature" },
      { patric_id: second.subjectId, feature_id: "same-feature" },
    ]);

    expect(
      selectedFeatureIds([rowFor(first, details), rowFor(second, details)]),
    ).toEqual(["same-feature"]);
  });

  it("gives nothing for a subject that is not a fig| feature", () => {
    const custom = hitOf("WP_000001.1");
    // Even a stray feature id on such a row is not a BV-BRC feature.
    const row = { ...rowFor(custom, new Map()), featureId: "stray" };

    expect(selectedFeatureIds([row])).toEqual([]);
  });

  it("gives nothing for a hit whose lookup found no feature_id, rather than its patric_id", () => {
    const hit = hitOf("fig|1.1.peg.1");
    const details = indexHitDetails([{ patric_id: hit.subjectId }]);

    expect(details.get(hit.subjectId)?.featureId).toBeNull();
    expect(selectedFeatureIds([rowFor(hit, details)])).toEqual([]);
  });

  it("gives nothing for a hit the lookup has not found at all", () => {
    expect(selectedFeatureIds([rowFor(hitOf("fig|1.1.peg.1"), new Map())])).toEqual(
      [],
    );
  });

  it("keeps the ids of the hits that have one when others have none", () => {
    const withFeature = hitOf("fig|1.1.peg.1");
    const withoutFeature = hitOf("fig|1.1.peg.2");
    const custom = hitOf("WP_000001.1");
    const details = indexHitDetails([
      { patric_id: withFeature.subjectId, feature_id: "feature-1" },
      { patric_id: withoutFeature.subjectId },
    ]);

    expect(
      selectedFeatureIds([
        rowFor(withoutFeature, details),
        rowFor(withFeature, details),
        rowFor(custom, details),
      ]),
    ).toEqual(["feature-1"]);
  });

  it("gives nothing for an empty selection", () => {
    expect(selectedFeatureIds([])).toEqual([]);
  });
});

/** The shape of the table's own row (`BlastTableRow` in `blast-hits-table.tsx`): an interface extending `Record<string, unknown>`. */
interface TableShapedRow extends Record<string, unknown> {
  key: string;
  subjectId: string;
  isFeatureId: boolean;
  genomeId: string | null;
  featureId: string | null;
  isPending: boolean;
}

describe("blastActionRows", () => {
  // A compile-time check (`pnpm typecheck` fails if the table's row interface stops being assignable); the
  // assertions only show the call ran.
  it("accepts rows typed like the table's own row interface", () => {
    const selectedRows: TableShapedRow[] = [
      {
        key: "q1\tfig|1.1.peg.1",
        subjectId: "fig|1.1.peg.1",
        isFeatureId: true,
        genomeId: "1.1",
        featureId: "feature-1",
        isPending: false,
      },
    ];

    expect(
      blastActionRows({
        selectedRows,
        fields: ["feature_id"],
        maxRows: 100,
        actionLabel: "Services",
      }),
    ).toHaveLength(1);
    expect(selectedFeatureIds(selectedRows)).toHaveLength(1);
  });

  describe("for the id fields", () => {
    it("gives one row per unique feature for feature_id", () => {
      const rows = distinctRows(3);
      const duplicate = { ...rows[0], key: "another-query\tsame" };

      const result = blastActionRows({
        selectedRows: [...rows, duplicate],
        fields: ["feature_id"],
        maxRows: 100,
        actionLabel: "Services",
      });

      expect(result.map((row) => row.feature_id)).toEqual(
        rows.map((row) => row.featureId),
      );
    });

    it("gives one row for two subjects that resolve to the same feature, with the first one's genome_id", () => {
      const first = hitOf("fig|1.1.peg.1");
      const second = hitOf("fig|2.2.peg.1");
      const details = indexHitDetails([
        { patric_id: first.subjectId, feature_id: "same-feature" },
        { patric_id: second.subjectId, feature_id: "same-feature" },
      ]);

      expect(
        blastActionRows({
          selectedRows: [rowFor(first, details), rowFor(second, details)],
          fields: ["feature_id", "genome_id"],
          maxRows: 100,
          actionLabel: "Services",
        }),
      ).toEqual([{ feature_id: "same-feature", genome_id: "1.1" }]);
    });

    it("reads genome_id from the hit, one row per unique feature", () => {
      const rows = distinctRows(2);

      const result = blastActionRows({
        selectedRows: rows,
        fields: ["genome_id"],
        maxRows: 100,
        actionLabel: "Services",
      });

      expect(result).toEqual([
        expect.objectContaining({ genome_id: "1033744.3" }),
        expect.objectContaining({ genome_id: "1033744.3" }),
      ]);
    });

    it("skips a hit with no real feature id, and a subject that is not a feature", () => {
      const noFeature = hitOf("fig|1.1.peg.1");
      const custom = hitOf("WP_000001.1");
      const found = hitOf("fig|1.1.peg.2");
      const details = indexHitDetails([
        { patric_id: noFeature.subjectId },
        { patric_id: found.subjectId, feature_id: "feature-2" },
      ]);

      const result = blastActionRows({
        selectedRows: [
          rowFor(noFeature, details),
          // Even a stray feature id on such a row is not a BV-BRC feature.
          { ...rowFor(custom, details), featureId: "stray" },
          rowFor(found, details),
        ],
        fields: ["feature_id"],
        maxRows: 100,
        actionLabel: "Group",
      });

      expect(result.map((row) => row.feature_id)).toEqual(["feature-2"]);
    });

    it("gives no rows when no selected hit has a feature, so the caller can say none are associated", () => {
      const custom = hitOf("WP_000001.1");

      expect(
        blastActionRows({
          selectedRows: [rowFor(custom, new Map())],
          fields: ["feature_id"],
          maxRows: 100,
          actionLabel: "Services",
        }),
      ).toEqual([]);
    });

    it("throws the limit message when Services has 101 unique features", () => {
      expect(() =>
        blastActionRows({
          selectedRows: distinctRows(101),
          fields: ["feature_id"],
          maxRows: 100,
          actionLabel: "Services",
        }),
      ).toThrow(
        "Services supports at most 100 features. Narrow the selection and try again.",
      );
    });

    it("passes exactly the limit", () => {
      expect(
        blastActionRows({
          selectedRows: distinctRows(100),
          fields: ["feature_id"],
          maxRows: 100,
          actionLabel: "Services",
        }),
      ).toHaveLength(100);
    });

    it("compares the limit with unique features, so 150 hits over 100 features pass", () => {
      const unique = distinctRows(100);
      const selectedRows = Array.from({ length: 150 }, (_, index) => ({
        ...unique[index % 100],
        key: `query-${String(index)}\t${unique[index % 100].subjectId}`,
      }));

      const result = blastActionRows({
        selectedRows,
        fields: ["feature_id"],
        maxRows: 100,
        actionLabel: "Services",
      });

      expect(result).toHaveLength(100);
    });

    it("names the action in the limit message", () => {
      expect(() =>
        blastActionRows({
          selectedRows: distinctRows(3),
          fields: ["feature_id"],
          maxRows: 2,
          actionLabel: "Group",
        }),
      ).toThrow(
        "Group supports at most 2 features. Narrow the selection and try again.",
      );
    });
  });

  describe("for COPY (any other field list)", () => {
    const fields = ["queryId", "subjectId", "identityPercent"];

    it("returns every selected hit row, including a repeated subject and a non-feature subject", () => {
      const [first] = sampleHits;
      const repeat = hitOf(first.subjectId, "another-query");
      const custom = hitOf("WP_000001.1");
      const details = indexHitDetails([featureRow(first)]);
      const selectedRows = [
        rowFor(first, details, { identityPercent: 98.5 }),
        rowFor(repeat, details, { identityPercent: 97 }),
        rowFor(custom, details, { identityPercent: 40 }),
      ];

      const result = blastActionRows({
        selectedRows,
        fields,
        maxRows: 5_000,
        actionLabel: "Copy",
      });

      expect(result).toHaveLength(3);
      expect(result.map((row) => row.subjectId)).toEqual([
        first.subjectId,
        first.subjectId,
        "WP_000001.1",
      ]);
      expect(result.map((row) => row.queryId)).toEqual([
        first.queryId,
        "another-query",
        "q1",
      ]);
      expect(result.map((row) => row.identityPercent)).toEqual([98.5, 97, 40]);
    });

    it("counts rows, not unique features, against the limit", () => {
      const unique = distinctRows(1);
      const selectedRows = [unique[0], { ...unique[0] }, { ...unique[0] }];

      expect(() =>
        blastActionRows({
          selectedRows,
          fields,
          maxRows: 2,
          actionLabel: "Copy",
        }),
      ).toThrow(
        "Copy supports at most 2 rows. Narrow the selection and try again.",
      );
      expect(
        blastActionRows({
          selectedRows,
          fields,
          maxRows: 3,
          actionLabel: "Copy",
        }),
      ).toHaveLength(3);
    });

    it("writes a limit of thousands with a separator", () => {
      const [row] = distinctRows(1);

      expect(() =>
        blastActionRows({
          selectedRows: Array.from({ length: 5_001 }, () => row),
          fields,
          maxRows: 5_000,
          actionLabel: "Copy",
        }),
      ).toThrow(
        "Copy supports at most 5,000 rows. Narrow the selection and try again.",
      );
    });

    it.each([
      ["mixes an id field with a column", ["feature_id", "subjectId"]],
      ["is empty", []],
    ])("treats a field list that %s as COPY", (_label, listedFields) => {
      const rows = distinctRows(2);

      const result = blastActionRows({
        selectedRows: [rows[0], { ...rows[0] }],
        fields: listedFields,
        maxRows: 5_000,
        actionLabel: "Copy",
      });

      expect(result).toHaveLength(2);
    });

    it("gives no rows for an empty selection", () => {
      expect(
        blastActionRows({
          selectedRows: [],
          fields,
          maxRows: 5_000,
          actionLabel: "Copy",
        }),
      ).toEqual([]);
    });
  });
});

describe("featureActionBlockedReason", () => {
  it("says the details are loading while the lookup is pending", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 2,
        featureCount: 0,
        lookupPending: true,
        selectionUnresolved: false,
      }),
    ).toBe("Loading feature details…");
  });

  it("keeps saying so while another chunk is still pending, even when a selected hit already has a feature", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 2,
        featureCount: 1,
        lookupPending: true,
        selectionUnresolved: false,
      }),
    ).toBe("Loading feature details…");
  });

  it("points at the lookup's own message when it failed and no selected hit has a feature", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 2,
        featureCount: 0,
        lookupPending: false,
        selectionUnresolved: true,
      }),
    ).toBe("Feature details could not be loaded; see the message above.");
  });

  it("says there is no BV-BRC feature when the lookup answered and none is selected", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 2,
        featureCount: 0,
        lookupPending: false,
        selectionUnresolved: false,
      }),
    ).toBe("No BV-BRC features in this selection");
  });

  it("is null when a selected hit has a feature", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 2,
        featureCount: 1,
        lookupPending: false,
        selectionUnresolved: false,
      }),
    ).toBeNull();
  });

  it("blocks a selection the failed lookup resolved only in part, even when other selected hits have a feature", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 3,
        featureCount: 2,
        lookupPending: false,
        selectionUnresolved: true,
      }),
    ).toBe("Feature details could not be loaded; see the message above.");
  });

  it("is null for an empty selection, which the rail already disables by itself", () => {
    expect(
      featureActionBlockedReason({
        selectedCount: 0,
        featureCount: 0,
        lookupPending: true,
        selectionUnresolved: false,
      }),
    ).toBeNull();
  });
});

describe("hasUnresolvedFeatures", () => {
  const resolved = { key: "a", subjectId: "fig|1.1.peg.1", isFeatureId: true, genomeId: "1.1", featureId: "F1" };
  const unresolved = { key: "b", subjectId: "fig|1.1.peg.2", isFeatureId: true, genomeId: "1.1", featureId: null };
  const custom = { key: "c", subjectId: "contig_7", isFeatureId: false, genomeId: null, featureId: null };

  it("is true when the lookup failed and a selected BV-BRC hit has no feature id, though another has one", () => {
    expect(hasUnresolvedFeatures([resolved, unresolved], true)).toBe(true);
  });

  it("is true when the lookup failed for every selected BV-BRC hit", () => {
    expect(hasUnresolvedFeatures([unresolved], true)).toBe(true);
  });

  it("is false when every selected BV-BRC hit has its feature id", () => {
    expect(hasUnresolvedFeatures([resolved, custom], true)).toBe(false);
  });

  it("is false without a failed lookup: a missing feature id is then the Data API's answer", () => {
    expect(hasUnresolvedFeatures([resolved, unresolved], false)).toBe(false);
  });

  it("never counts a subject that is not a BV-BRC feature", () => {
    expect(hasUnresolvedFeatures([custom], true)).toBe(false);
  });
});
