import type { ViewRegistry } from "../view-types";
import {
  viewRegistry,
  viewSegments,
  legacyViewTargets,
} from "../view-registry";

// Cast to the loose ViewRegistry type so every entry is a ViewTypeEntry rather
// than the narrow inferred literals.
const reg = viewRegistry as ViewRegistry;

describe("viewRegistry", () => {
  it("serves exactly the ten view segments proxy.ts mirrors", () => {
    expect(viewSegments).toEqual([
      "taxonomy",
      "genome",
      "feature",
      "epitope",
      "surveillance",
      "serology",
      "strain",
      "domains-and-motifs",
      "protein-structure",
      "experiment",
    ]);
  });

  it("keys each entry by its own segment", () => {
    for (const [key, entry] of Object.entries(reg)) {
      expect(entry.segment).toBe(key);
    }
  });

  it("marks strain and domains-and-motifs as list-only (no legacy singular)", () => {
    expect(reg.strain.legacySingular).toBeUndefined();
    expect(reg["domains-and-motifs"].legacySingular).toBeUndefined();
  });

  it("gives experiment the ExperimentComparison legacy singular name", () => {
    expect(reg.experiment.legacySingular).toBe("ExperimentComparison");
  });

  it("maps every legacy name to a unique existing segment", () => {
    const names = Object.values(reg).flatMap(
      (e) =>
        [
          e.legacySingular,
          ...(e.legacySingularAliases ?? []),
          e.legacyList,
          ...(e.legacyListAliases ?? []),
        ].filter(Boolean) as string[],
    );
    expect(names.length).toBeGreaterThanOrEqual(10);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(legacyViewTargets[name]).toBeDefined();
      expect(reg[legacyViewTargets[name]?.segment ?? ""]).toBeDefined();
    }
  });
});
