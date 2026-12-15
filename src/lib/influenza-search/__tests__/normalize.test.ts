import { applyFluChange, fluFieldVisibility } from "../normalize";
import { fluPresets } from "../options";
import { defaultFluSearchState, maxMultiSelect, type FluSearchState } from "../types";

function presetState(id: string): FluSearchState {
  const preset = fluPresets.find((entry) => entry.id === id);
  if (!preset) throw new Error(`Unknown preset ${id}`);
  return applyFluChange(defaultFluSearchState, preset.apply);
}

describe("virus types", () => {
  it("never lets virusTypes go empty and keeps canonical order", () => {
    expect(applyFluChange(defaultFluSearchState, { virusTypes: [] }).virusTypes).toEqual(["A"]);
    expect(applyFluChange(defaultFluSearchState, { virusTypes: ["B", "A"] }).virusTypes).toEqual([
      "A",
      "B",
    ]);
    expect(
      applyFluChange(defaultFluSearchState, { virusTypes: ["D", "C", "B", "A", "A"] }).virusTypes,
    ).toEqual(["A", "B", "C", "D"]);
  });

  it("clears flu A fields when A is deselected", () => {
    const withA = applyFluChange(defaultFluSearchState, {
      fullSubtype: ["H5N1"],
      haSubtype: ["5"],
      naSubtype: ["1"],
      h5Clade: "2.3.4.4b",
      subclade: "2.3.4.4b.1",
    });
    expect(withA.h5Clade).toBe("2.3.4.4b");

    const next = applyFluChange(withA, { virusTypes: ["B"] });
    expect(next).toMatchObject({
      fullSubtype: [],
      haSubtype: [],
      naSubtype: [],
      h1CladeGlobal: "",
      h1CladeUs: "",
      h3Clade: "",
      h5Clade: "",
      subclade: "",
    });
  });

  it("clears the flu B subtype when B is deselected and keeps it while B stays", () => {
    const both = applyFluChange(defaultFluSearchState, {
      virusTypes: ["A", "B"],
      fluBSubtype: ["Victoria"],
      fullSubtype: ["H1N1"],
    });
    expect(both.fluBSubtype).toEqual(["Victoria"]);

    const withoutB = applyFluChange(both, { virusTypes: ["A"] });
    expect(withoutB.fluBSubtype).toEqual([]);
    expect(withoutB.fullSubtype).toEqual(["H1N1"]);

    const withoutA = applyFluChange(both, { virusTypes: ["B"] });
    expect(withoutA.fluBSubtype).toEqual(["Victoria"]);
    expect(withoutA.fullSubtype).toEqual([]);
  });

  it("drops the NA segment unless A or B is selected", () => {
    const segments = ["NA", "HA"] as const;
    expect(
      applyFluChange(defaultFluSearchState, { virusTypes: ["A"], segments: [...segments] })
        .segments,
    ).toEqual(["HA", "NA"]);
    expect(
      applyFluChange(defaultFluSearchState, { virusTypes: ["B"], segments: [...segments] })
        .segments,
    ).toEqual(["HA", "NA"]);
    expect(
      applyFluChange(defaultFluSearchState, { virusTypes: ["C", "D"], segments: [...segments] })
        .segments,
    ).toEqual(["HA"]);

    const withNa = applyFluChange(defaultFluSearchState, { segments: ["PB2", "NA"] });
    expect(applyFluChange(withNa, { virusTypes: ["C"] }).segments).toEqual(["PB2"]);
  });

  it("keeps the segments in display order without duplicates", () => {
    const state = applyFluChange(defaultFluSearchState, { segments: ["NS", "PB2", "NS", "HA"] });
    expect(state.segments).toEqual(["PB2", "HA", "NS"]);
  });

  it("shows the subtype rows by virus type", () => {
    expect(fluFieldVisibility(defaultFluSearchState)).toMatchObject({
      subtypeSection: true,
      fluA: true,
      fluB: false,
      naSegment: true,
    });
    const onlyB = applyFluChange(defaultFluSearchState, { virusTypes: ["B"] });
    expect(fluFieldVisibility(onlyB)).toMatchObject({
      subtypeSection: true,
      fluA: false,
      fluB: true,
      naSegment: true,
    });
    const cAndD = applyFluChange(defaultFluSearchState, { virusTypes: ["C", "D"] });
    expect(fluFieldVisibility(cAndD)).toMatchObject({
      subtypeSection: false,
      fluA: false,
      fluB: false,
      naSegment: false,
    });
  });
});

describe("data type", () => {
  it("protein clears segments and completeGenome", () => {
    const state = applyFluChange(defaultFluSearchState, { completeGenome: true, segments: ["HA"] });
    expect(state).toMatchObject({ completeGenome: true, segments: ["HA"] });
    const protein = applyFluChange(state, { dataType: "protein" });
    expect(protein.segments).toEqual([]);
    expect(protein.completeGenome).toBe(false);
  });

  it("keeps segments and completeGenome out of a protein search", () => {
    const protein = applyFluChange(defaultFluSearchState, {
      dataType: "protein",
      completeGenome: true,
      segments: ["HA"],
    });
    expect(protein).toMatchObject({ completeGenome: false, segments: [] });
  });

  it("clears gene and product when the type is not protein", () => {
    const protein = applyFluChange(defaultFluSearchState, {
      dataType: "protein",
      gene: "HA",
      product: "hemagglutinin",
    });
    expect(protein).toMatchObject({ gene: "HA", product: "hemagglutinin" });

    for (const dataType of ["genome", "segment"] as const) {
      expect(applyFluChange(protein, { dataType })).toMatchObject({ gene: "", product: "" });
    }
    expect(
      applyFluChange(defaultFluSearchState, { gene: "HA", product: "hemagglutinin" }),
    ).toMatchObject({ gene: "", product: "" });
  });

  it("keeps the sequence status when the type changes", () => {
    const segment = applyFluChange(defaultFluSearchState, {
      dataType: "segment",
      sequenceStatus: "Partial",
    });
    expect(applyFluChange(segment, { dataType: "genome" }).sequenceStatus).toBe("Partial");
  });

  it.each([
    [
      "genome",
      {
        segmentsSection: true,
        proteinSection: false,
        sequenceStatus: false,
        completeGenome: true,
      },
    ],
    [
      "segment",
      {
        segmentsSection: true,
        proteinSection: false,
        sequenceStatus: true,
        completeGenome: true,
      },
    ],
    [
      "protein",
      {
        segmentsSection: false,
        proteinSection: true,
        sequenceStatus: false,
        completeGenome: false,
      },
    ],
  ] as const)("shows the %s sections", (dataType, expected) => {
    const state = applyFluChange(defaultFluSearchState, { dataType });
    expect(fluFieldVisibility(state)).toMatchObject(expected);
  });
});

describe("complete genome and length", () => {
  it("clears the length and disables it when completeGenome is on for a genome search", () => {
    const state = applyFluChange(defaultFluSearchState, { lengthFrom: "1600", lengthTo: "2400" });
    expect(fluFieldVisibility(state).lengthDisabled).toBe(false);

    const complete = applyFluChange(state, { completeGenome: true });
    expect(complete).toMatchObject({ lengthFrom: "", lengthTo: "" });
    expect(fluFieldVisibility(complete).lengthDisabled).toBe(true);
  });

  it("clears a length that arrives in the same patch as completeGenome", () => {
    const state = applyFluChange(defaultFluSearchState, {
      completeGenome: true,
      lengthFrom: "1600",
      lengthTo: "2400",
    });
    expect(state).toMatchObject({ lengthFrom: "", lengthTo: "" });
  });

  it("enables the length again when completeGenome is cleared", () => {
    const complete = applyFluChange(defaultFluSearchState, { completeGenome: true });
    const unchecked = applyFluChange(complete, { completeGenome: false });
    expect(fluFieldVisibility(unchecked).lengthDisabled).toBe(false);
    expect(applyFluChange(unchecked, { lengthFrom: "1700" }).lengthFrom).toBe("1700");
  });

  it("never disables the length outside a genome search", () => {
    const segment = applyFluChange(defaultFluSearchState, {
      dataType: "segment",
      completeGenome: true,
      lengthFrom: "900",
      lengthTo: "1100",
    });
    expect(segment).toMatchObject({ completeGenome: true, lengthFrom: "900", lengthTo: "1100" });
    expect(fluFieldVisibility(segment).lengthDisabled).toBe(false);

    const protein = applyFluChange(defaultFluSearchState, {
      dataType: "protein",
      completeGenome: true,
      lengthFrom: "200",
    });
    expect(protein.lengthFrom).toBe("200");
    expect(fluFieldVisibility(protein).lengthDisabled).toBe(false);
  });

  it("empties the length when a complete-genome state turns from segment into genome", () => {
    const segment = applyFluChange(defaultFluSearchState, {
      dataType: "segment",
      completeGenome: true,
      lengthFrom: "900",
    });
    expect(applyFluChange(segment, { dataType: "genome" }).lengthFrom).toBe("");
  });
});

describe("clades follow the H restriction", () => {
  it("hides H1/H3 clades when full subtype is H5N1", () => {
    const state = applyFluChange(defaultFluSearchState, {
      fullSubtype: ["H5N1"],
      h1CladeGlobal: "1A",
      h1CladeUs: "alpha",
      h3Clade: "3C.2a",
      h5Clade: "2.3.4.4b",
    });
    expect(state).toMatchObject({
      h1CladeGlobal: "",
      h1CladeUs: "",
      h3Clade: "",
      h5Clade: "2.3.4.4b",
    });
    expect(fluFieldVisibility(state)).toMatchObject({
      h1: false,
      h3: false,
      h5: true,
      clades: true,
    });
  });

  it("derives the H numbers from the full subtype, case-insensitively", () => {
    const state = applyFluChange(defaultFluSearchState, { fullSubtype: ["h1n1", "H3N2"] });
    expect(fluFieldVisibility(state)).toMatchObject({ h1: true, h3: true, h5: false });
  });

  it("falls back to the H subtype numbers when no full subtype is set", () => {
    const state = applyFluChange(defaultFluSearchState, { haSubtype: ["3"] });
    expect(fluFieldVisibility(state)).toMatchObject({ h1: false, h3: true, h5: false });
  });

  it("lets the full subtype take precedence over the H subtype", () => {
    const state = applyFluChange(defaultFluSearchState, {
      fullSubtype: ["H5N1"],
      haSubtype: ["1", "3"],
    });
    expect(fluFieldVisibility(state)).toMatchObject({ h1: false, h3: false, h5: true });
  });

  it("ignores a full subtype that does not start with H and a number", () => {
    const state = applyFluChange(defaultFluSearchState, { fullSubtype: ["mixed"] });
    expect(fluFieldVisibility(state)).toMatchObject({ h1: true, h3: true, h5: true });
    const mixed = applyFluChange(defaultFluSearchState, { fullSubtype: ["mixed", "H3N2"] });
    expect(fluFieldVisibility(mixed)).toMatchObject({ h1: false, h3: true, h5: false });
  });

  it("shows every clade field when no H number restricts them", () => {
    expect(fluFieldVisibility(defaultFluSearchState)).toMatchObject({
      h1: true,
      h3: true,
      h5: true,
      clades: true,
    });
  });

  it("empties a clade the restriction hides when the subtype changes", () => {
    const h5 = applyFluChange(defaultFluSearchState, { fullSubtype: ["H5N1"], h5Clade: "2.3.2.1e" });
    expect(h5.h5Clade).toBe("2.3.2.1e");
    const h1 = applyFluChange(h5, { fullSubtype: ["H1N1"] });
    expect(h1.h5Clade).toBe("");
  });

  it("hides the clade row, and empties the sub-clade with it, when H1, H3 and H5 are all hidden", () => {
    const state = applyFluChange(defaultFluSearchState, {
      fullSubtype: ["H7N9"],
      subclade: "x",
      h5Clade: "2.3.4.4b",
    });
    expect(fluFieldVisibility(state)).toMatchObject({
      h1: false,
      h3: false,
      h5: false,
      clades: false,
    });
    expect(state.h5Clade).toBe("");
    expect(state.subclade).toBe("");
  });

  it("empties a chosen sub-clade when a later subtype hides the whole clade row, and keeps it while one clade shows", () => {
    const h5 = applyFluChange(defaultFluSearchState, { fullSubtype: ["H5N1"], subclade: "2.3.4.4b.1" });
    expect(h5.subclade).toBe("2.3.4.4b.1");

    const h2 = applyFluChange(h5, { fullSubtype: ["H2N2"] });

    expect(h2.subclade).toBe("");
    // Another subtype that shows a clade keeps the choice.
    expect(applyFluChange(h5, { fullSubtype: ["H3N2"] }).subclade).toBe("2.3.4.4b.1");
  });

  it("drops the sub-clade of a restored bookmark whose subtype hides the clade row", () => {
    // A legacy bookmark restores through `applyFluChange` from the blank form.
    const restored = applyFluChange(defaultFluSearchState, { fullSubtype: ["H2N2"], subclade: "J.2" });

    expect(restored.fullSubtype).toEqual(["H2N2"]);
    expect(restored.subclade).toBe("");
  });

  it("hides every clade without influenza A", () => {
    const state = applyFluChange(defaultFluSearchState, { virusTypes: ["B"] });
    expect(fluFieldVisibility(state)).toMatchObject({
      h1: false,
      h3: false,
      h5: false,
      clades: false,
    });
  });
});

describe("state and province", () => {
  it("is hidden with no continent and no country", () => {
    expect(fluFieldVisibility(defaultFluSearchState).state).toBe(false);
  });

  it("hides the state and clears it when no country is chosen", () => {
    const state = applyFluChange(defaultFluSearchState, { stateProvince: "Iowa" });
    expect(state.stateProvince).toBe("");
    expect(fluFieldVisibility(state).state).toBe(false);

    const northAmerica = applyFluChange(defaultFluSearchState, {
      geographicGroup: "North America",
      stateProvince: "Iowa",
    });
    expect(northAmerica.stateProvince).toBe("");
    expect(fluFieldVisibility(northAmerica).state).toBe(false);
  });

  it("shows the state once USA is chosen", () => {
    const state = applyFluChange(defaultFluSearchState, {
      isolationCountry: ["USA"],
      stateProvince: "Iowa",
    });
    expect(state.stateProvince).toBe("Iowa");
    expect(fluFieldVisibility(state).state).toBe(true);
  });

  it("clears the state when the United States is removed from the countries", () => {
    const withState = applyFluChange(defaultFluSearchState, {
      isolationCountry: ["USA", "Canada"],
      stateProvince: "Iowa",
    });
    expect(withState.stateProvince).toBe("Iowa");
    expect(applyFluChange(withState, { isolationCountry: ["Canada"] }).stateProvince).toBe("");
    expect(applyFluChange(withState, { isolationCountry: [] }).stateProvince).toBe("");
  });

  it("clears the state when a continent other than North America is chosen", () => {
    const withState = applyFluChange(defaultFluSearchState, {
      isolationCountry: ["USA"],
      stateProvince: "Iowa",
    });
    expect(withState.stateProvince).toBe("Iowa");
    const asia = applyFluChange(withState, { geographicGroup: "Asia", isolationCountry: ["USA"] });
    expect(asia.stateProvince).toBe("");
    expect(fluFieldVisibility(asia).state).toBe(false);
  });

  it("keeps the state under North America", () => {
    const state = applyFluChange(defaultFluSearchState, {
      geographicGroup: "North America",
      isolationCountry: ["USA"],
      stateProvince: "Iowa",
    });
    expect(state.stateProvince).toBe("Iowa");
    expect(fluFieldVisibility(state).state).toBe(true);
  });

  it("clears the state when countries are chosen and none is the United States", () => {
    const state = applyFluChange(defaultFluSearchState, {
      isolationCountry: ["Canada", "Mexico"],
      stateProvince: "Iowa",
    });
    expect(state.stateProvince).toBe("");
    expect(fluFieldVisibility(state).state).toBe(false);
  });

  it.each([["USA"], ["usa"], ["United States"], ["united states"]])(
    "keeps the state when %s is among the countries",
    (country) => {
      const state = applyFluChange(defaultFluSearchState, {
        isolationCountry: ["Canada", country],
        stateProvince: "Iowa",
      });
      expect(state.stateProvince).toBe("Iowa");
      expect(fluFieldVisibility(state).state).toBe(true);
    },
  );

  it("clears the state for a North American country that is not the United States", () => {
    const state = applyFluChange(defaultFluSearchState, {
      geographicGroup: "North America",
      isolationCountry: ["Canada"],
      stateProvince: "Iowa",
    });
    expect(state.stateProvince).toBe("");
  });
});

describe("dependent clears", () => {
  it("clears the host names when the host group changes", () => {
    const state = applyFluChange(defaultFluSearchState, {
      hostGroup: "Avian",
      hostName: ["Chicken", "Duck"],
    });
    expect(state.hostName).toEqual(["Chicken", "Duck"]);

    expect(applyFluChange(state, { hostGroup: "Human" }).hostName).toEqual([]);
    expect(applyFluChange(state, { hostGroup: "" }).hostName).toEqual([]);
  });

  it("keeps the host names while the host group stays", () => {
    const state = applyFluChange(defaultFluSearchState, {
      hostGroup: "Avian",
      hostName: ["Chicken"],
    });
    expect(applyFluChange(state, { hostGroup: "Avian" }).hostName).toEqual(["Chicken"]);
    expect(applyFluChange(state, { hostName: ["Chicken", "Duck"] }).hostName).toEqual([
      "Chicken",
      "Duck",
    ]);
  });

  it("clears the countries when the continent changes", () => {
    const state = applyFluChange(defaultFluSearchState, {
      geographicGroup: "Europe",
      isolationCountry: ["France", "Spain"],
    });
    expect(state.isolationCountry).toEqual(["France", "Spain"]);

    expect(applyFluChange(state, { geographicGroup: "Asia" }).isolationCountry).toEqual([]);
    expect(applyFluChange(state, { geographicGroup: "" }).isolationCountry).toEqual([]);
    expect(applyFluChange(state, { geographicGroup: "Europe" }).isolationCountry).toEqual([
      "France",
      "Spain",
    ]);
  });

  it("keeps a host or country that the same patch sets", () => {
    const state = applyFluChange(defaultFluSearchState, {
      hostGroup: "Human",
      hostName: ["Human"],
      geographicGroup: "Asia",
      isolationCountry: ["Japan"],
    });
    expect(state).toMatchObject({ hostName: ["Human"], isolationCountry: ["Japan"] });
  });

  it("clears the state and the countries together when the continent moves away from North America", () => {
    const state = applyFluChange(defaultFluSearchState, {
      geographicGroup: "North America",
      isolationCountry: ["USA"],
      stateProvince: "Iowa",
    });
    const asia = applyFluChange(state, { geographicGroup: "Asia" });
    expect(asia).toMatchObject({ isolationCountry: [], stateProvince: "" });
  });
});

describe("multi-select limits", () => {
  it("caps multi-selects at 5", () => {
    const state = applyFluChange(defaultFluSearchState, {
      hostName: ["a", "b", "c", "d", "e", "f"],
    });
    expect(state.hostName).toHaveLength(5);
    expect(state.hostName).toEqual(["a", "b", "c", "d", "e"]);
    expect(maxMultiSelect).toBe(5);
  });

  const cappedFields: [
    "hostName" | "isolationCountry" | "haSubtype" | "naSubtype" | "fullSubtype" | "fluBSubtype",
    Partial<FluSearchState>,
  ][] = [
    ["hostName", {}],
    ["isolationCountry", {}],
    ["haSubtype", {}],
    ["naSubtype", {}],
    ["fullSubtype", {}],
    ["fluBSubtype", { virusTypes: ["A", "B"] }],
  ];

  it.each(cappedFields)("caps %s at the first five values", (field, extra) => {
    const state = applyFluChange(defaultFluSearchState, {
      ...extra,
      [field]: ["1", "2", "3", "4", "5", "6", "7"],
    });
    expect(state[field]).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("drops empty and repeated values", () => {
    const state = applyFluChange(defaultFluSearchState, {
      hostName: ["", "Chicken", "Chicken", "Duck"],
    });
    expect(state.hostName).toEqual(["Chicken", "Duck"]);
  });
});

describe("patching", () => {
  it("ignores undefined values in a patch", () => {
    const state = applyFluChange(defaultFluSearchState, { season: "24-25" });
    const next = applyFluChange(state, { season: undefined, strainName: "A/test/1/2024" });
    expect(next).toMatchObject({ season: "24-25", strainName: "A/test/1/2024" });
  });

  it("does not mutate its input or share arrays with it", () => {
    const before = structuredClone(defaultFluSearchState);
    const state = applyFluChange(defaultFluSearchState, {});
    expect(defaultFluSearchState).toEqual(before);
    expect(state).toEqual(before);
    expect(state.virusTypes).not.toBe(defaultFluSearchState.virusTypes);
    expect(state.hostName).not.toBe(defaultFluSearchState.hostName);
    expect(state.fullSubtype).not.toBe(defaultFluSearchState.fullSubtype);
    expect(state.segments).not.toBe(defaultFluSearchState.segments);
    expect(state.advanced).not.toBe(defaultFluSearchState.advanced);
  });

  it("copies the advanced rows instead of sharing the array or the row objects", () => {
    const withRow = applyFluChange(defaultFluSearchState, {
      advanced: [{ op: "AND", column: "genome_name", kind: "str", value: "x" }],
    });
    const next = applyFluChange(withRow, {});
    expect(next.advanced).toEqual(withRow.advanced);
    expect(next.advanced).not.toBe(withRow.advanced);
    expect(next.advanced[0]).not.toBe(withRow.advanced[0]);
  });

  it("leaves the default state unchanged when a returned advanced array or row is edited", () => {
    const before = structuredClone(defaultFluSearchState);
    const blank = applyFluChange(defaultFluSearchState, {});
    blank.advanced.push({ op: "OR", column: "season", kind: "str", value: "24-25" });
    expect(defaultFluSearchState.advanced).toEqual([]);

    const withRow = applyFluChange(defaultFluSearchState, {
      advanced: [{ op: "AND", column: "genome_name", kind: "str", value: "x" }],
    });
    const edited = applyFluChange(withRow, {});
    expect(edited.advanced).toHaveLength(1);
    edited.advanced[0].value = "changed";
    expect(withRow.advanced).toEqual([
      { op: "AND", column: "genome_name", kind: "str", value: "x" },
    ]);
    expect(defaultFluSearchState).toEqual(before);
  });

  it("does not share the advanced rows of the patch with the result", () => {
    const rows: FluSearchState["advanced"] = [
      { op: "AND", column: "genome_name", kind: "str", value: "x" },
    ];
    const state = applyFluChange(defaultFluSearchState, { advanced: rows });
    expect(state.advanced).not.toBe(rows);
    expect(state.advanced[0]).not.toBe(rows[0]);
  });

  it("passes the fields it has no rule for through", () => {
    const advanced = [
      { op: "AND", column: "genome_name", kind: "str", value: "x" },
    ] satisfies FluSearchState["advanced"];
    const state = applyFluChange(defaultFluSearchState, {
      accessions: "CY098641",
      bioproject: "PRJNA1102327",
      passage: "Egg1",
      showAdvanced: true,
      advanced,
      fullCollectionDate: true,
      excludeDeprecated: false,
    });
    expect(state).toMatchObject({
      accessions: "CY098641",
      bioproject: "PRJNA1102327",
      passage: "Egg1",
      showAdvanced: true,
      advanced,
      fullCollectionDate: true,
      excludeDeprecated: false,
    });
  });

  it("is idempotent", () => {
    const messy = applyFluChange(defaultFluSearchState, {
      dataType: "segment",
      virusTypes: ["C", "B"],
      fullSubtype: ["H5N1"],
      hostName: ["a", "b", "c", "d", "e", "f"],
      isolationCountry: ["Canada"],
      stateProvince: "Iowa",
      segments: ["NA", "PB2"],
      completeGenome: true,
      lengthFrom: "10",
    });
    expect(applyFluChange(messy, {})).toEqual(messy);
  });
});

describe("presets", () => {
  it("lists the three legacy presets in order", () => {
    expect(fluPresets.map((preset) => [preset.id, preset.label])).toEqual([
      ["h5n1_2024", "H5N1 Outbreak 2024"],
      ["h5n1_2321e", "H5N1 Avian 2.3.2.1e"],
      ["h5n1_2344b", "H5N1 Human 2.3.4.4b"],
    ]);
  });

  it("H5N1 Outbreak 2024 preset equals the ticket state", () => {
    expect(presetState("h5n1_2024")).toEqual({
      ...defaultFluSearchState,
      fullSubtype: ["H5N1"],
      collectionDateFrom: "2024-01-01",
      collectionDateTo: "2026-12-31",
      completeGenome: true,
    });
  });

  it("H5N1 Avian 2.3.2.1e keeps its host group and clade", () => {
    expect(presetState("h5n1_2321e")).toMatchObject({
      virusTypes: ["A"],
      fullSubtype: ["H5N1"],
      hostGroup: "Avian",
      hostName: [],
      h5Clade: "2.3.2.1e",
    });
  });

  it("H5N1 Human 2.3.4.4b keeps the host that arrives with its host group", () => {
    expect(presetState("h5n1_2344b")).toMatchObject({
      virusTypes: ["A"],
      fullSubtype: ["H5N1"],
      hostGroup: "Human",
      hostName: ["Human"],
      h5Clade: "2.3.4.4b",
    });
  });

  it("applies every preset as a change that normalizes to itself", () => {
    for (const preset of fluPresets) {
      const state = presetState(preset.id);
      expect(applyFluChange(state, {})).toEqual(state);
    }
  });
});
