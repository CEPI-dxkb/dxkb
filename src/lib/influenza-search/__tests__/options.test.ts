import {
  fluHaSubtypeOptions,
  fluHostGroups,
  fluNaSubtypeOptions,
  fluSegmentNumbers,
  fluSegments,
  fluSequenceStatuses,
  fluTaxonIds,
} from "../options";
import { fluVirusTypes } from "../types";

describe("influenza option lists", () => {
  it("lists the segments in display order with their segment numbers", () => {
    expect(fluSegments.map((segment) => [segment, fluSegmentNumbers[segment]])).toEqual([
      ["PB2", 1],
      ["PB1", 2],
      ["PA", 3],
      ["HA", 4],
      ["NP", 5],
      ["NA", 6],
      ["M", 7],
      ["NS", 8],
    ]);
  });

  it("holds one species taxon id per virus type", () => {
    expect(fluTaxonIds).toEqual({ A: 2955291, B: 2955465, C: 2955935, D: 2955744 });
    expect(fluVirusTypes.map((type) => fluTaxonIds[type])).toEqual([
      2955291, 2955465, 2955935, 2955744,
    ]);
  });

  it("lists the legacy host groups", () => {
    expect(fluHostGroups).toEqual([
      "Human",
      "Non-human Mammal",
      "Avian",
      "Insect",
      "Fish",
      "Plant",
      "Environment",
      "Sea Mammal",
      "Crustaceans",
      "Lab host",
      "Amphibian",
    ]);
  });

  it("lists H1 to H18 and N1 to N11 with the number as the value", () => {
    expect(fluHaSubtypeOptions).toHaveLength(18);
    expect(fluHaSubtypeOptions[0]).toEqual({ value: "1", label: "H1" });
    expect(fluHaSubtypeOptions[17]).toEqual({ value: "18", label: "H18" });
    expect(fluNaSubtypeOptions).toHaveLength(11);
    expect(fluNaSubtypeOptions[0]).toEqual({ value: "1", label: "N1" });
    expect(fluNaSubtypeOptions[10]).toEqual({ value: "11", label: "N11" });
  });

  it("lists the sequence statuses", () => {
    expect(fluSequenceStatuses).toEqual(["Complete", "Partial"]);
  });
});
