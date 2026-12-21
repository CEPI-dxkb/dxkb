import { fluAdvancedField } from "../advanced-fields";
import { buildInfluenzaSearch } from "../build-query";
import { applyFluChange } from "../normalize";
import { fluPresets } from "../options";
import { defaultFluSearchState, type FluAdvancedRow, type FluSearchState } from "../types";
import {
  fluCriteriaTypeNotice,
  fluSegmentBookmarkNotice,
  fluSegmentLengthNotice,
  fluStateNotice,
  isDefaultFluState,
  maxFluHashLength,
  maxRestoredAdvancedRows,
  parseFluHash,
  serializeFluHash,
} from "../url-state";

/** The hash exactly as the ticket quotes it (every reserved character percent-encoded). */
const ticketHash =
  "#fluSearch=%7B%22version%22%3A1%2C%22dataType%22%3A%22genome%22%2C%22virusTypes%22%3A%5B%22A%22%5D%2C%22fields%22%3A%7B%22excludeDeprecated%22%3Atrue%2C%22collectionDateFrom%22%3A%222024-01-01%22%2C%22collectionDateTo%22%3A%222026-12-31%22%2C%22completeGenome%22%3Atrue%2C%22fullSubtype%22%3A%5B%22H5N1%22%5D%7D%2C%22accessions%22%3A%22%22%2C%22advanced%22%3A%5B%5D%2C%22showAdvanced%22%3Afalse%7D";

function edit(patch: Partial<FluSearchState>): FluSearchState {
  return applyFluChange(defaultFluSearchState, patch);
}

function h5n1Outbreak(): FluSearchState {
  const preset = fluPresets.find((entry) => entry.id === "h5n1_2024");
  if (!preset) throw new Error("Unknown preset h5n1_2024");
  return edit(preset.apply);
}

/** A hash whose `fluSearch` param is `json`, written the way the legacy page wrote it. */
function legacyHash(json: unknown): string {
  return `#fluSearch=${encodeURIComponent(JSON.stringify(json))}`;
}

/** The raw (decoded) `fluSearch` JSON of a hash. */
function fluSearchJson(hash: string): unknown {
  const text = new URLSearchParams(hash.replace(/^#/, "")).get("fluSearch");
  return text === null ? undefined : JSON.parse(text);
}

function restored(hash: string): FluSearchState {
  const result = parseFluHash(hash);
  if (!result) throw new Error(`Expected ${hash} to restore a state`);
  return result.state;
}

function roundTrip(state: FluSearchState): FluSearchState {
  return restored(serializeFluHash(state).hash);
}

describe("parseFluHash", () => {
  it("restores the ticket's hash as the H5N1 Outbreak 2024 state", () => {
    expect(parseFluHash(ticketHash)).toEqual({ state: h5n1Outbreak() });
  });

  it("accepts the hash without its leading #", () => {
    expect(restored(ticketHash.slice(1))).toEqual(h5n1Outbreak());
  });

  it("restores the form the Jira text shows, where : and , are encoded and quotes and braces are not", () => {
    const text = new URLSearchParams(ticketHash.slice(1)).get("fluSearch");
    if (text === null) throw new Error("The ticket hash lost its fluSearch param");
    const looseHash = `#fluSearch=${text.replaceAll(":", "%3A").replaceAll(",", "%2C")}`;
    expect(looseHash).toContain('{"version"%3A1%2C"dataType"%3A"genome"');
    expect(restored(looseHash)).toEqual(h5n1Outbreak());
  });

  it("restores the first fluSearch when the hash has two", () => {
    const first = ticketHash;
    const second = legacyHash({ version: 1, dataType: "protein", virusTypes: ["B"], fields: {} });

    expect(restored(`${first}&${second.slice(1)}`)).toEqual(h5n1Outbreak());
    expect(restored(`${second}&${first.slice(1)}`).dataType).toBe("protein");
  });

  it("restores fluSearch among other params, before or after it", () => {
    const param = ticketHash.slice(1);

    expect(restored(`#view_tab=genomes&${param}&fluReturn=abc`)).toEqual(h5n1Outbreak());
    expect(restored(`#top&${param}`)).toEqual(h5n1Outbreak());
    expect(restored(`#${param}&top`)).toEqual(h5n1Outbreak());
  });

  it("restores nothing when another # follows the value, because the anchor is read as part of it", () => {
    expect(parseFluHash(`${ticketHash}#top`)).toBeNull();
  });

  it("restores the legacy + for a space", () => {
    const json = JSON.stringify({
      version: 1,
      dataType: "genome",
      virusTypes: ["A"],
      fields: { excludeDeprecated: true, strainName: "A/New York/392/2004" },
      accessions: "",
      advanced: [],
      showAdvanced: false,
    });
    const plusHash = `#fluSearch=${new URLSearchParams({ fluSearch: json }).toString().slice("fluSearch=".length)}`;
    expect(plusHash).toContain("New+York");
    expect(restored(plusHash).strainName).toBe("A/New York/392/2004");
  });

  it("restores a legacy segment bookmark as genome, with a notice", () => {
    const result = parseFluHash(
      legacyHash({
        version: 1,
        dataType: "segment",
        virusTypes: ["A"],
        fields: { excludeDeprecated: true, segHA: true, sequenceStatus: "Complete" },
        accessions: "",
        advanced: [],
        showAdvanced: false,
      }),
    );
    expect(result?.state.dataType).toBe("genome");
    expect(result?.state.segments).toEqual(["HA"]);
    expect(result?.notice).toBe(
      "Segment / sequence search is not available in DXKB yet; showing Genome / Strain.",
    );
    expect(result?.notice).toBe(fluSegmentBookmarkNotice);
  });

  it("clears the length range of a legacy segment bookmark, which filtered segment length, and says so", () => {
    const result = parseFluHash(
      legacyHash({
        version: 1,
        dataType: "segment",
        virusTypes: ["A"],
        fields: { excludeDeprecated: true, segHA: true, seqLengthFrom: "1700", seqLengthTo: "1800" },
        accessions: "",
        advanced: [],
        showAdvanced: false,
      }),
    );
    expect(result?.state).toMatchObject({ dataType: "genome", segments: ["HA"], lengthFrom: "", lengthTo: "" });
    expect(result?.notice).toBe(`${fluSegmentBookmarkNotice} ${fluSegmentLengthNotice}`);
    expect(result?.notice).toContain("The bookmark's length range was not restored");
  });

  it("keeps the length range of a genome or protein bookmark", () => {
    const fields = { excludeDeprecated: true, seqLengthFrom: "1700", seqLengthTo: "1800" };
    for (const dataType of ["genome", "protein"]) {
      const result = parseFluHash(
        legacyHash({ version: 1, dataType, virusTypes: ["A"], fields, accessions: "", advanced: [], showAdvanced: false }),
      );
      expect(result?.state).toMatchObject({ lengthFrom: "1700", lengthTo: "1800" });
      expect(result?.notice).toBeUndefined();
    }
  });

  describe("a bookmarked State", () => {
    function stateBookmark(fields: Record<string, unknown>): string {
      return legacyHash({ version: 1, dataType: "genome", virusTypes: ["A"], fields, accessions: "", advanced: [], showAdvanced: false });
    }

    it("is cleared, with a notice, when no country is chosen (the legacy page showed State then)", () => {
      const result = parseFluHash(stateBookmark({ excludeDeprecated: true, stateProvince: "Texas" }));
      expect(result?.state.stateProvince).toBe("");
      expect(result?.notice).toBe(fluStateNotice);
      expect(result?.notice).toContain("State applies to the United States only");
    });

    it("is cleared, with a notice, when only other countries are chosen", () => {
      const result = parseFluHash(
        stateBookmark({ excludeDeprecated: true, isolationCountry: ["Canada"], stateProvince: "Ontario" }),
      );
      expect(result?.state).toMatchObject({ isolationCountry: ["Canada"], stateProvince: "" });
      expect(result?.notice).toBe(fluStateNotice);
    });

    it("is cleared, with a notice, under a continent other than North America", () => {
      const result = parseFluHash(
        stateBookmark({
          excludeDeprecated: true,
          geographicGroup: "Asia",
          isolationCountry: ["USA"],
          stateProvince: "Texas",
        }),
      );
      expect(result?.state.stateProvince).toBe("");
      expect(result?.notice).toBe(fluStateNotice);
    });

    it("is restored, without a notice, when the United States is a chosen country", () => {
      const result = parseFluHash(
        stateBookmark({ excludeDeprecated: true, isolationCountry: ["USA"], stateProvince: "Texas" }),
      );
      expect(result?.state).toMatchObject({ isolationCountry: ["USA"], stateProvince: "Texas" });
      expect(result?.notice).toBeUndefined();
    });

    it("gives no notice when the bookmark held no State", () => {
      expect(parseFluHash(stateBookmark({ excludeDeprecated: true, stateProvince: "" }))?.notice).toBeUndefined();
      expect(parseFluHash(stateBookmark({ excludeDeprecated: true }))?.notice).toBeUndefined();
    });

    it("joins its notice to the segment notice", () => {
      const result = parseFluHash(
        legacyHash({
          version: 1,
          dataType: "segment",
          virusTypes: ["A"],
          fields: { excludeDeprecated: true, stateProvince: "Texas" },
        }),
      );
      expect(result?.notice).toBe(`${fluSegmentBookmarkNotice} ${fluStateNotice}`);
    });
  });

  it("gives no notice for a genome or protein bookmark", () => {
    expect(parseFluHash(ticketHash)?.notice).toBeUndefined();
    const protein = parseFluHash(
      legacyHash({
        version: 1,
        dataType: "protein",
        virusTypes: ["A"],
        fields: { excludeDeprecated: true, gene: "HA" },
      }),
    );
    expect(protein?.state).toMatchObject({ dataType: "protein", gene: "HA" });
    expect(protein?.notice).toBeUndefined();
  });

  it("falls back to genome for an unknown data type", () => {
    const result = parseFluHash(legacyHash({ version: 1, dataType: "nonsense", fields: {} }));
    expect(result?.state.dataType).toBe("genome");
    expect(result?.notice).toBeUndefined();
  });

  it("returns null when there is no state to restore", () => {
    expect(parseFluHash("")).toBeNull();
    expect(parseFluHash("#")).toBeNull();
    expect(parseFluHash("#view_tab=genomes")).toBeNull();
    expect(parseFluHash("#fluSearch=")).toBeNull();
  });

  it("returns null for malformed JSON", () => {
    expect(parseFluHash("#fluSearch=%7Bnot-json")).toBeNull();
    expect(parseFluHash("#fluSearch=undefined")).toBeNull();
    expect(parseFluHash("#fluSearch=null")).toBeNull();
    expect(parseFluHash("#fluSearch=%5B%5D")).toBeNull();
    expect(parseFluHash("#fluSearch=7")).toBeNull();
  });

  it("returns null for a version other than 1 or no version", () => {
    expect(parseFluHash(legacyHash({ version: 2, fields: {} }))).toBeNull();
    expect(parseFluHash(legacyHash({ version: "1", fields: {} }))).toBeNull();
    expect(parseFluHash(legacyHash({ fields: {} }))).toBeNull();
  });

  it("returns null when fields is not an object", () => {
    expect(parseFluHash(legacyHash({ version: 1, fields: "x" }))).toBeNull();
    expect(parseFluHash(legacyHash({ version: 1, fields: null }))).toBeNull();
    expect(parseFluHash(legacyHash({ version: 1, fields: ["excludeDeprecated"] }))).toBeNull();
    expect(parseFluHash(legacyHash({ version: 1 }))).toBeNull();
  });

  it("restores a missing excludeDeprecated as false, as the legacy schema does", () => {
    const state = restored(legacyHash({ version: 1, dataType: "genome", fields: {} }));
    expect(state.excludeDeprecated).toBe(false);
    expect(state.virusTypes).toEqual(["A"]);
  });

  it("restores excludeDeprecated only for a literal true", () => {
    expect(restored(legacyHash({ version: 1, fields: { excludeDeprecated: true } }))).toMatchObject(
      { excludeDeprecated: true },
    );
    for (const value of ["true", 1, "yes", null, false]) {
      const state = restored(legacyHash({ version: 1, fields: { excludeDeprecated: value } }));
      expect(state.excludeDeprecated).toBe(false);
    }
  });

  it("maps the legacy keys: lengthFrom/To and segXX", () => {
    const state = restored(
      legacyHash({
        version: 1,
        fields: {
          seqLengthFrom: "1600",
          seqLengthTo: "2400",
          segPB2: true,
          segHA: true,
          segNS: true,
          segNP: false,
        },
      }),
    );
    expect(state).toMatchObject({ lengthFrom: "1600", lengthTo: "2400" });
    expect(state.segments).toEqual(["PB2", "HA", "NS"]);
  });

  it("ignores the legacy Reference key and any other unknown key", () => {
    const state = restored(
      legacyHash({
        version: 1,
        fields: { excludeDeprecated: true, reference: "Reference", nonsense: "x", lengthFrom: "9" },
        extra: 1,
      }),
    );
    expect(state).toEqual(edit({}));
  });

  it("keeps only strings in a text field", () => {
    const state = restored(
      legacyHash({
        version: 1,
        fields: { strainName: 5, season: ["57-58"], hostGroup: "Avian", passage: null },
      }),
    );
    expect(state).toMatchObject({ strainName: "", season: "", hostGroup: "Avian", passage: "" });
  });

  it("keeps only string entries of a multi-select, at most five", () => {
    const state = restored(
      legacyHash({
        version: 1,
        fields: {
          fullSubtype: ["H5N1", 3, null, "H1N1", "H3N2", "H7N9", "H9N2", "H2N2", "H4N6"],
          hostName: "Human",
          isolationCountry: [{}, "USA"],
        },
      }),
    );
    expect(state.fullSubtype).toEqual(["H5N1", "H1N1", "H3N2", "H7N9", "H9N2"]);
    expect(state.hostName).toEqual([]);
    expect(state.isolationCountry).toEqual(["USA"]);
  });

  it("drops unknown virus types and falls back to A when none is left", () => {
    expect(
      restored(legacyHash({ version: 1, virusTypes: ["B", "Z", 3, "A"], fields: {} })).virusTypes,
    ).toEqual(["A", "B"]);
    expect(restored(legacyHash({ version: 1, virusTypes: ["Z"], fields: {} })).virusTypes).toEqual([
      "A",
    ]);
    expect(restored(legacyHash({ version: 1, virusTypes: [], fields: {} })).virusTypes).toEqual([
      "A",
    ]);
    expect(restored(legacyHash({ version: 1, virusTypes: "A", fields: {} })).virusTypes).toEqual([
      "A",
    ]);
    expect(restored(legacyHash({ version: 1, fields: {} })).virusTypes).toEqual(["A"]);
  });

  it("applies the form's rules to what it restores", () => {
    // B only: the flu A subtype and clade values a bookmark carries are not searchable.
    const state = restored(
      legacyHash({
        version: 1,
        virusTypes: ["B"],
        fields: { fullSubtype: ["H5N1"], h5Clade: "2.3.4.4b", fluBSubtype: ["Victoria"] },
      }),
    );
    expect(state).toMatchObject({
      virusTypes: ["B"],
      fullSubtype: [],
      h5Clade: "",
      fluBSubtype: ["Victoria"],
    });
  });

  it("restores host group and host name together", () => {
    const state = restored(
      legacyHash({
        version: 1,
        fields: { hostGroup: "Human", hostName: ["Human"], geographicGroup: "Asia" },
      }),
    );
    expect(state).toMatchObject({
      hostGroup: "Human",
      hostName: ["Human"],
      geographicGroup: "Asia",
      isolationCountry: [],
    });
  });

  it("restores accessions and showAdvanced", () => {
    const state = restored(
      legacyHash({
        version: 1,
        fields: {},
        accessions: "CY098641\nCY098642, CY098643",
        showAdvanced: true,
      }),
    );
    expect(state.accessions).toBe("CY098641\nCY098642, CY098643");
    expect(state.showAdvanced).toBe(true);
    expect(restored(legacyHash({ version: 1, fields: {}, showAdvanced: "true" })).showAdvanced).toBe(
      false,
    );
    expect(restored(legacyHash({ version: 1, fields: {}, accessions: 5 })).accessions).toBe("");
  });

  describe("advanced rows", () => {
    function advancedOf(rows: unknown): FluAdvancedRow[] {
      return restored(legacyHash({ version: 1, fields: {}, advanced: rows })).advanced;
    }

    it("restores a text row, a numeric row, a decimal row and a date row", () => {
      expect(
        advancedOf([
          { op: "AND", column: "host_group", type: "str", value: "Human" },
          { op: "OR", column: "genome_length", type: "numeric", from: "1000", to: "2000" },
          { op: "NOT", column: "gc_content", type: "decimal", from: "40.5", to: "45" },
          { op: "AND", column: "completion_date", type: "date", from: "2020-01-01", to: "2021" },
        ]),
      ).toEqual([
        { op: "AND", column: "host_group", kind: "str", value: "Human" },
        { op: "OR", column: "genome_length", kind: "numeric", from: "1000", to: "2000" },
        { op: "NOT", column: "gc_content", kind: "numeric", from: "40.5", to: "45" },
        { op: "AND", column: "completion_date", kind: "date", from: "2020-01-01", to: "2021" },
      ]);
    });

    describe("a bookmarked type that is not the field's", () => {
      /** The legacy page offered Contig N50 and the CheckM fields as numbers; here they are text. */
      function legacyContigBookmark(row: Record<string, unknown>): string {
        return legacyHash({
          version: 1,
          fields: {},
          advanced: [{ op: "AND", column: "contig_n50", type: "numeric", ...row }],
        });
      }

      it("restores the row as the field's kind, and drops a range that cannot be a text value", () => {
        const result = parseFluHash(legacyContigBookmark({ from: "1000", to: "2000" }));
        expect(result?.state.advanced).toEqual([{ op: "AND", column: "contig_n50", kind: "str", value: "" }]);
        expect(result?.notice).toBe(fluCriteriaTypeNotice);
      });

      it("drops a one-sided bound too: 'at least 1000' is not the value 1000", () => {
        const result = parseFluHash(legacyContigBookmark({ from: "1000" }));
        expect(result?.state.advanced).toEqual([{ op: "AND", column: "contig_n50", kind: "str", value: "" }]);
        expect(result?.notice).toBe(fluCriteriaTypeNotice);
      });

      it("keeps a range that names one value as that text value, without a notice", () => {
        const result = parseFluHash(legacyContigBookmark({ from: "1000", to: "1000" }));
        expect(result?.state.advanced).toEqual([{ op: "AND", column: "contig_n50", kind: "str", value: "1000" }]);
        expect(result?.notice).toBeUndefined();
      });

      it("reads the legacy decimal type as numeric, so a one-value range still becomes the text value", () => {
        const result = parseFluHash(legacyContigBookmark({ type: "decimal", from: "1000", to: "1000" }));
        expect(result?.state.advanced).toEqual([{ op: "AND", column: "contig_n50", kind: "str", value: "1000" }]);
        expect(result?.notice).toBeUndefined();
      });

      it("reads an unknown type as none, so the row takes its field's kind with nothing dropped", () => {
        const result = parseFluHash(legacyContigBookmark({ type: "weird", from: "1000", to: "2000" }));
        expect(result?.state.advanced).toEqual([{ op: "AND", column: "contig_n50", kind: "str", value: "" }]);
        expect(result?.notice).toBeUndefined();
      });

      it("gives no notice when the mismatched row had nothing to lose", () => {
        const result = parseFluHash(legacyContigBookmark({}));
        expect(result?.state.advanced).toEqual([{ op: "AND", column: "contig_n50", kind: "str", value: "" }]);
        expect(result?.notice).toBeUndefined();
      });

      it("restores a text, numeric or date value under the wrong type as the field's kind, values dropped", () => {
        const result = parseFluHash(
          legacyHash({
            version: 1,
            fields: {},
            advanced: [
              { op: "AND", column: "genome_length", type: "str", value: "5000" },
              { op: "AND", column: "completion_date", type: "numeric", from: "2020", to: "2021" },
              { op: "AND", column: "host_group", type: "date", from: "2020", to: "2021" },
            ],
          }),
        );
        expect(result?.state.advanced).toEqual([
          { op: "AND", column: "genome_length", kind: "numeric", from: "", to: "" },
          { op: "AND", column: "completion_date", kind: "date", from: "", to: "" },
          { op: "AND", column: "host_group", kind: "str", value: "" },
        ]);
        expect(result?.notice).toBe(fluCriteriaTypeNotice);
      });

      it("searches without the 'is searched by text' error, and writes the corrected type back", () => {
        const state = restored(legacyContigBookmark({ from: "1000", to: "1000" }));
        const search = buildInfluenzaSearch(state);
        expect(search.ok).toBe(true);
        expect(search.ok && search.rql).toContain("eq(contig_n50,1000)");

        const written = fluSearchJson(serializeFluHash(state).hash);
        expect(written).toMatchObject({ advanced: [{ column: "contig_n50", type: "str", value: "1000" }] });
        expect(restored(serializeFluHash(state).hash)).toEqual(state);
      });

      it("searches a row whose values were dropped as no row at all", () => {
        const search = buildInfluenzaSearch(restored(legacyContigBookmark({ from: "1000", to: "2000" })));
        expect(search.ok).toBe(true);
        expect(search.ok && search.rql).not.toContain("contig_n50");
      });
    });

    it("restores at most the first maxRestoredAdvancedRows rows, and says rows were dropped", () => {
      const rows = Array.from({ length: 5_000 }, (_, index) => ({
        op: "AND",
        column: "host_group",
        type: "str",
        value: `value ${String(index)}`,
      }));
      const result = parseFluHash(legacyHash({ version: 1, fields: {}, advanced: rows }));
      expect(result?.state.advanced).toHaveLength(maxRestoredAdvancedRows);
      expect(result?.state.advanced[0]).toMatchObject({ value: "value 0" });
      expect(result?.state.advanced.at(-1)).toMatchObject({ value: `value ${String(maxRestoredAdvancedRows - 1)}` });
      expect(result?.notice).toContain(`first ${String(maxRestoredAdvancedRows)}`);
    });

    it("restores exactly maxRestoredAdvancedRows rows without a notice", () => {
      const rows = Array.from({ length: maxRestoredAdvancedRows }, (_, index) => ({
        op: "AND",
        column: "host_group",
        type: "str",
        value: `value ${String(index)}`,
      }));
      const result = parseFluHash(legacyHash({ version: 1, fields: {}, advanced: rows }));
      expect(result?.state.advanced).toHaveLength(maxRestoredAdvancedRows);
      expect(result?.notice).toBeUndefined();
    });

    it("counts only rows that restore towards the cap", () => {
      const junk = Array.from({ length: 200 }, () => ({ op: "AND", column: "not_a_field", type: "str", value: "x" }));
      const real = { op: "AND", column: "host_group", type: "str", value: "Human" };
      const result = parseFluHash(legacyHash({ version: 1, fields: {}, advanced: [...junk, real] }));
      expect(result?.state.advanced).toEqual([{ op: "AND", column: "host_group", kind: "str", value: "Human" }]);
      expect(result?.notice).toBeUndefined();
    });

    it("drops rows with an empty, header or unknown column", () => {
      expect(
        advancedOf([
          { op: "AND", column: "", type: "str", value: "x" },
          { op: "AND", column: "----- General Info -----", type: "str", value: "x" },
          { op: "AND", column: "-genome_name", type: "str", value: "x" },
          { op: "AND", column: "not_a_field", type: "str", value: "x" },
          { op: "AND", column: "collection_date_dr", type: "date", from: "2020", to: "2021" },
          { op: "AND", column: "host_group", type: "str", value: "Human" },
        ]),
      ).toEqual([{ op: "AND", column: "host_group", kind: "str", value: "Human" }]);
    });

    it("turns an invalid operator into AND", () => {
      expect(
        advancedOf([
          { op: "XOR", column: "host_group", type: "str", value: "a" },
          { column: "host_group", type: "str", value: "b" },
          { op: "or", column: "host_group", type: "str", value: "c" },
        ]).map((row) => row.op),
      ).toEqual(["AND", "AND", "AND"]);
    });

    it("drops the operator of the first row: the form shows none there, so a hand-made NOT or OR must not act", () => {
      expect(
        advancedOf([
          { op: "NOT", column: "host_group", type: "str", value: "Human" },
          { op: "NOT", column: "host_name", type: "str", value: "Chicken" },
        ]).map((row) => row.op),
      ).toEqual(["AND", "NOT"]);
      expect(
        advancedOf([{ op: "OR", column: "host_group", type: "str", value: "Human" }]).map((row) => row.op),
      ).toEqual(["AND"]);
    });

    it("takes the first row after the dropped ones as the first row", () => {
      expect(
        advancedOf([
          { op: "AND", column: "", type: "str", value: "x" },
          { op: "NOT", column: "not_a_field", type: "str", value: "x" },
          { op: "NOT", column: "host_group", type: "str", value: "Human" },
          { op: "NOT", column: "host_name", type: "str", value: "Chicken" },
        ]).map((row) => row.op),
      ).toEqual(["AND", "NOT"]);
    });

    it("keeps a row whose value is empty, as legacy does", () => {
      expect(advancedOf([{ op: "AND", column: "host_group", type: "str", value: "" }])).toEqual([
        { op: "AND", column: "host_group", kind: "str", value: "" },
      ]);
    });

    it("takes the kind from the column when the row names none or an unknown one", () => {
      expect(
        advancedOf([
          { op: "AND", column: "genome_length", from: "1", to: "2" },
          { op: "AND", column: "host_group", type: "weird", value: "x" },
        ]).map((row) => row.kind),
      ).toEqual(["numeric", "str"]);
    });

    it("ignores rows that are not objects and a non-array", () => {
      expect(advancedOf([null, 4, "x", ["host_group"]])).toEqual([]);
      expect(advancedOf("host_group")).toEqual([]);
      expect(advancedOf({ column: "host_group" })).toEqual([]);
    });

    it("coerces a row's values to strings", () => {
      expect(
        advancedOf([
          { op: "AND", column: "host_group", type: "str", value: 7 },
          { op: "AND", column: "genome_length", type: "numeric", from: 1, to: null },
        ]),
      ).toEqual([
        { op: "AND", column: "host_group", kind: "str", value: "" },
        { op: "AND", column: "genome_length", kind: "numeric", from: "", to: "" },
      ]);
    });
  });
});

describe("serializeFluHash", () => {
  it("writes the default state as nothing", () => {
    expect(serializeFluHash(defaultFluSearchState)).toEqual({ hash: "", tooLarge: false });
  });

  it("writes a hash that starts with # and holds a fluSearch param", () => {
    const { hash, tooLarge } = serializeFluHash(h5n1Outbreak());
    expect(tooLarge).toBe(false);
    expect(hash).toMatch(/^#fluSearch=/);
    expect(hash).not.toMatch(/^##/);
  });

  it("writes the legacy schema with only the non-empty fields, in the legacy order", () => {
    expect(fluSearchJson(serializeFluHash(h5n1Outbreak()).hash)).toEqual({
      version: 1,
      dataType: "genome",
      virusTypes: ["A"],
      fields: {
        excludeDeprecated: true,
        collectionDateFrom: "2024-01-01",
        collectionDateTo: "2026-12-31",
        completeGenome: true,
        fullSubtype: ["H5N1"],
      },
      accessions: "",
      advanced: [],
      showAdvanced: false,
    });
    const text = new URLSearchParams(serializeFluHash(h5n1Outbreak()).hash.slice(1)).get(
      "fluSearch",
    );
    const ticketText = new URLSearchParams(ticketHash.slice(1)).get("fluSearch");
    expect(text).toBe(ticketText);
  });

  it("omits excludeDeprecated when it is off and writes the legacy key names", () => {
    const state = edit({
      excludeDeprecated: false,
      lengthFrom: "1600",
      lengthTo: "2400",
      segments: ["PB2", "NS"],
    });
    expect(fluSearchJson(serializeFluHash(state).hash)).toMatchObject({
      fields: { seqLengthFrom: "1600", seqLengthTo: "2400", segPB2: true, segNS: true },
    });
    const fields = (fluSearchJson(serializeFluHash(state).hash) as { fields: object }).fields;
    expect(fields).not.toHaveProperty("excludeDeprecated");
    expect(fields).not.toHaveProperty("lengthFrom");
    expect(fields).not.toHaveProperty("segments");
    expect(fields).not.toHaveProperty("segHA");
  });

  it("writes a state that only turns exclude deprecated off", () => {
    const { hash } = serializeFluHash(edit({ excludeDeprecated: false }));
    expect(hash).toMatch(/^#fluSearch=/);
    expect(restored(hash).excludeDeprecated).toBe(false);
  });

  it("writes showAdvanced alone as a non-default state", () => {
    const { hash } = serializeFluHash(edit({ showAdvanced: true }));
    expect(hash).toMatch(/^#fluSearch=/);
    expect(restored(hash).showAdvanced).toBe(true);
  });

  it("writes the row type as the row kind and only the keys that kind uses", () => {
    const rows: FluAdvancedRow[] = [
      { op: "AND", column: "host_group", kind: "str", value: "Human" },
      { op: "NOT", column: "genome_length", kind: "numeric", from: "1", to: "2" },
      { op: "OR", column: "completion_date", kind: "date", from: "2020", to: "2021" },
    ];
    expect(fluSearchJson(serializeFluHash(edit({ advanced: rows })).hash)).toMatchObject({
      advanced: [
        { op: "AND", column: "host_group", type: "str", value: "Human" },
        { op: "NOT", column: "genome_length", type: "numeric", from: "1", to: "2" },
        { op: "OR", column: "completion_date", type: "date", from: "2020", to: "2021" },
      ],
    });
  });

  it("drops advanced rows that name no searchable column", () => {
    const state = edit({
      advanced: [
        { op: "AND", column: "", kind: "str", value: "x" },
        { op: "AND", column: "----- Status -----", kind: "str", value: "x" },
        { op: "AND", column: "host_group", kind: "str", value: "Human" },
      ],
    });
    expect(fluSearchJson(serializeFluHash(state).hash)).toMatchObject({
      advanced: [{ column: "host_group" }],
    });
  });

  it("treats a state whose only extra is an unusable advanced row as the default", () => {
    const state = edit({ advanced: [{ op: "AND", column: "", kind: "str", value: "" }] });
    expect(isDefaultFluState(state)).toBe(true);
    expect(serializeFluHash(state).hash).toBe("");
  });

  it("encodes with readable : and , and no raw & or space", () => {
    const { hash } = serializeFluHash(edit({ strainName: "A/cattle & co, 1+1 #1" }));
    expect(hash).toContain("%22version%22:1,");
    expect(hash).not.toContain(" ");
    expect(hash).toContain("%26");
    expect(hash).toContain("%23");
    expect(hash).toContain("%2B");
    expect(hash.slice(1).split("&")).toHaveLength(1);
  });

  describe("other hash params", () => {
    it("preserves them and puts fluSearch among them", () => {
      const { hash } = serializeFluHash(h5n1Outbreak(), "#view_tab=genomes");
      expect(hash).toMatch(/^#view_tab=genomes&fluSearch=/);
      expect(restored(hash)).toEqual(h5n1Outbreak());
    });

    it("replaces an existing fluSearch in place and removes fluReturn", () => {
      const { hash } = serializeFluHash(
        h5n1Outbreak(),
        "#fluSearch=%7B%7D&fluReturn=abc123&view_tab=genomes",
      );
      expect(hash).not.toContain("fluReturn");
      const params = new URLSearchParams(hash.slice(1));
      expect([...params.keys()]).toEqual(["fluSearch", "view_tab"]);
      expect(params.get("view_tab")).toBe("genomes");
      expect(restored(hash)).toEqual(h5n1Outbreak());
    });

    it("writes one fluSearch when the current hash has two, in the first one's place", () => {
      const { hash } = serializeFluHash(
        h5n1Outbreak(),
        "#fluSearch=%7B%7D&view_tab=genomes&fluSearch=%7B%22x%22%3A1%7D",
      );
      const params = new URLSearchParams(hash.slice(1));
      expect([...params.keys()]).toEqual(["fluSearch", "view_tab"]);
      expect(restored(hash)).toEqual(h5n1Outbreak());
    });

    it("keeps only the other params for the default state, without fluSearch or fluReturn", () => {
      expect(
        serializeFluHash(defaultFluSearchState, "#fluSearch=%7B%7D&view_tab=genomes&fluReturn=x"),
      ).toEqual({ hash: "#view_tab=genomes", tooLarge: false });
    });

    it("writes an empty hash when the default state leaves nothing", () => {
      expect(serializeFluHash(defaultFluSearchState, "#fluSearch=%7B%7D&fluReturn=x")).toEqual({
        hash: "",
        tooLarge: false,
      });
      expect(serializeFluHash(defaultFluSearchState, "")).toEqual({ hash: "", tooLarge: false });
    });

    it("accepts a currentHash without its leading #", () => {
      expect(serializeFluHash(defaultFluSearchState, "view_tab=genomes").hash).toBe(
        "#view_tab=genomes",
      );
    });
  });

  describe("size guard", () => {
    function oversizedState(): FluSearchState {
      const accessions = Array.from(
        { length: 500 },
        (_, index) => `CY${String(100000 + index)}`,
      ).join("\n");
      return edit({ accessions });
    }

    it("flags a state whose hash would pass the limit and writes no fluSearch", () => {
      const result = serializeFluHash(oversizedState());
      expect(result).toEqual({ hash: "", tooLarge: true });
    });

    it("keeps the other params of an oversized write, minus fluSearch and fluReturn", () => {
      const result = serializeFluHash(
        oversizedState(),
        "#fluSearch=%7B%7D&view_tab=genomes&fluReturn=x",
      );
      expect(result).toEqual({ hash: "#view_tab=genomes", tooLarge: true });
    });

    it("writes a state just under the limit and flags one just over", () => {
      function stateWithLength(length: number): FluSearchState {
        return edit({ accessions: "A".repeat(length) });
      }
      // One character of accessions is one character of hash; the rest is fixed.
      const overhead = serializeFluHash(stateWithLength(1)).hash.length - 1;
      const fits = serializeFluHash(stateWithLength(maxFluHashLength - overhead));
      expect(fits.tooLarge).toBe(false);
      expect(fits.hash).toHaveLength(maxFluHashLength);
      const over = serializeFluHash(stateWithLength(maxFluHashLength - overhead + 1));
      expect(over).toEqual({ hash: "", tooLarge: true });
    });

    it("limits the hash to 4000 characters", () => {
      expect(maxFluHashLength).toBe(4000);
    });
  });
});

describe("round trip", () => {
  const sample = fluAdvancedField("genome_length");
  const rows: FluAdvancedRow[] = [
    { op: "AND", column: "host_group", kind: "str", value: "Human" },
    { op: "OR", column: "genome_length", kind: "numeric", from: "1000", to: "2000" },
    { op: "NOT", column: "gc_content", kind: "numeric", from: "40.5", to: "" },
    { op: "AND", column: "completion_date", kind: "date", from: "2020-01-01", to: "2021-06" },
  ];

  it("uses columns of the kinds the rows claim", () => {
    expect(sample?.kind).toBe("numeric");
    for (const row of rows) expect(fluAdvancedField(row.column)?.kind).toBe(row.kind);
  });

  const cases: [string, FluSearchState][] = [
    ["the default with edits", edit({ strainName: "A/Texas/50/2012", season: "57-58" })],
    ["exclude deprecated off", edit({ excludeDeprecated: false, completeGenome: true })],
    ["H5N1 Outbreak 2024", h5n1Outbreak()],
    ["A and B with a B subtype", edit({ virusTypes: ["A", "B"], fluBSubtype: ["Victoria"] })],
    [
      "A and B with A subtypes and H, N numbers",
      edit({ virusTypes: ["B", "A"], haSubtype: ["5", "1"], naSubtype: ["1"] }),
    ],
    ["all four virus types", edit({ virusTypes: ["A", "B", "C", "D"] })],
    [
      "all five clade fields",
      edit({
        h1CladeGlobal: "1A.3.3.2",
        h1CladeUs: "alpha",
        h3Clade: "3C.2a1b",
        h5Clade: "2.3.4.4b",
        subclade: "2.3.4.4b.1",
      }),
    ],
    [
      "a host group and a host name together",
      edit({ hostGroup: "Human", hostName: ["Human"] }),
    ],
    [
      "a host group with several host names",
      edit({ hostGroup: "Avian", hostName: ["Chicken", "Duck", "Goose"] }),
    ],
    [
      "a continent and countries",
      edit({
        geographicGroup: "North America",
        isolationCountry: ["USA", "Canada"],
        stateProvince: "Texas",
      }),
    ],
    ["segments", edit({ segments: ["PB2", "HA", "NA", "NS"], lengthFrom: "1", lengthTo: "9" })],
    ["a protein search", edit({ dataType: "protein", gene: "HA", product: "hemagglutinin" })],
    [
      "dates and advanced fields",
      edit({
        collectionDateFrom: "2020",
        collectionDateTo: "2021-06-30",
        fullCollectionDate: true,
        submissionDateFrom: "2022-01-01",
        submissionDateTo: "2022-12-31",
        bioproject: "PRJNA1102327",
        isolationSource: "nasal swab",
        passage: "MDCK2",
        showAdvanced: true,
      }),
    ],
    ["advanced rows of each kind", edit({ advanced: rows, showAdvanced: true })],
    [
      "accessions with newlines",
      edit({ accessions: "CY098641\nCY098642,  CY098643\r\n\nCY098644 " }),
    ],
    [
      "values with unicode, spaces, commas and ampersands",
      edit({
        strainName: "A/São Paulo/1/2009 & co., \"quoted\" 100% #1 + more? é 日本語",
        isolationSource: "a&b=c,d;e/f",
        bioproject: "x y",
        accessions: "α β\tγ",
      }),
    ],
    [
      "a multi-select at its limit",
      edit({ fullSubtype: ["H1N1", "H3N2", "H5N1", "H7N9", "H9N2"] }),
    ],
  ];

  it.each(cases)("restores %s", (_name, state) => {
    expect(roundTrip(state)).toEqual(state);
  });

  it.each(cases)("restores %s when other hash params are present", (_name, state) => {
    const hash = serializeFluHash(state, "#view_tab=genomes&fluReturn=abc").hash;
    expect(hash).not.toContain("fluReturn");
    expect(restored(hash)).toEqual(state);
  });

  it("restores the ticket's hash after parsing and writing it again", () => {
    const state = restored(ticketHash);
    expect(roundTrip(state)).toEqual(state);
    expect(roundTrip(state)).toEqual(h5n1Outbreak());
  });

  it("survives host group Human with host name Human", () => {
    const state = edit({ hostGroup: "Human", hostName: ["Human"] });
    expect(state.hostName).toEqual(["Human"]);
    expect(roundTrip(state)).toEqual(state);
  });
});

describe("isDefaultFluState", () => {
  it("is true for the default state and a copy of it", () => {
    expect(isDefaultFluState(defaultFluSearchState)).toBe(true);
    expect(isDefaultFluState(edit({}))).toBe(true);
  });

  it("is false for any change a bookmark could carry", () => {
    const changes: Partial<FluSearchState>[] = [
      { dataType: "protein" },
      { virusTypes: ["A", "B"] },
      { virusTypes: ["B"] },
      { excludeDeprecated: false },
      { completeGenome: true },
      { hostGroup: "Avian" },
      { strainName: "x" },
      { segments: ["HA"] },
      { fullSubtype: ["H5N1"] },
      { accessions: "CY1" },
      { showAdvanced: true },
      { advanced: [{ op: "AND", column: "host_group", kind: "str", value: "" }] },
    ];
    for (const change of changes) {
      expect(isDefaultFluState(edit(change))).toBe(false);
    }
  });
});
