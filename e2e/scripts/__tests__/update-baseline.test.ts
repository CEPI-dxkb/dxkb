import { describe, expect, it } from "vitest";

import type { Violation } from "../../a11y/gate";
import type { ScanRecord } from "../../a11y/report";
import {
  buildObservedMaps,
  findUnobservedEntries,
  listBaselineEntries,
  updateBaseline,
} from "../update-baseline";

// The shape `baseline.generated.ts` has: a `"*"` wildcard and one route with
// its own, larger allowance in one theme.
const source = `import type { BaselineMap } from "./baseline";

const generatedBaseline: BaselineMap = {
  "*": {
    "dxkb-light": {
      "aria-command-name": { maxNodes: 99, ticket: "DXKBCORE-133" },
      "color-contrast": { maxNodes: 15, ticket: "DXKBCORE-174" },
    },
    "dxkb-dark": {
      "color-contrast": { maxNodes: 30, ticket: "DXKBCORE-174" },
    },
  },
  "organisms-viruses": {
    "dxkb-dark": {
      "color-contrast": { maxNodes: 110, ticket: "DXKBCORE-174" },
    },
  },
};

export default generatedBaseline;
`;

function violation(id: string, nodeCount: number): Violation {
  return {
    id,
    impact: "serious",
    tags: ["wcag2aa"],
    help: id,
    nodes: Array.from({ length: nodeCount }, () => ({ target: ["div"] })),
  };
}

function scan(
  route: string,
  theme: string,
  suppressed: Violation[],
  blocking: Violation[] = [],
): ScanRecord {
  return {
    project: "a11y-chromium",
    route,
    theme,
    retry: 0,
    blocking,
    suppressed,
    warnings: [],
  };
}

function update(records: ScanRecord[]) {
  const entries = listBaselineEntries(source);
  const observations = buildObservedMaps(records, entries);
  return {
    ...updateBaseline(source, observations),
    unobserved: findUnobservedEntries(entries, observations, records),
  };
}

function maxNodesOf(updated: string, route: string, theme: string, ruleId: string) {
  return listBaselineEntries(updated).find(
    (e) => e.route === route && e.theme === theme && e.ruleId === ruleId,
  )?.maxNodes;
}

describe("update-baseline", () => {
  it("raises the wildcard only from routes it governs, not from a route's own allowance", () => {
    const { updated, changes } = update([
      // Suppressed by its own dark entry: must not reach "*".
      scan("organisms-viruses", "dxkb-dark", [violation("color-contrast", 105)]),
      // No own light entry, so "*" light governs it.
      scan("organisms-viruses", "dxkb-light", [violation("color-contrast", 12)]),
      scan("home", "dxkb-dark", [violation("color-contrast", 20)]),
    ]);

    expect(maxNodesOf(updated, "*", "dxkb-dark", "color-contrast")).toBe(25);
    expect(maxNodesOf(updated, "*", "dxkb-light", "color-contrast")).toBe(17);
    expect(maxNodesOf(updated, "organisms-viruses", "dxkb-dark", "color-contrast")).toBe(110);
    expect(changes).toEqual([
      "*/dxkb-light/color-contrast: 15 → 17",
      "*/dxkb-dark/color-contrast: 30 → 25",
    ]);
  });

  it("observes suppressed violations only, never blocking ones", () => {
    const { updated } = update([
      scan(
        "home",
        "dxkb-dark",
        [violation("color-contrast", 20)],
        [violation("color-contrast", 80)],
      ),
    ]);

    expect(maxNodesOf(updated, "*", "dxkb-dark", "color-contrast")).toBe(25);
  });

  it("reports entries that suppressed nothing, keeps their values, and says when their route was not scanned", () => {
    const { updated, unobserved } = update([
      scan("home", "dxkb-light", [violation("color-contrast", 3)]),
      // The dark theme is scanned, and organisms-viruses is, but never the two
      // together, which is what its own entry needs.
      scan("home", "dxkb-dark", []),
      scan("organisms-viruses", "dxkb-light", []),
    ]);

    expect(unobserved).toEqual([
      {
        route: "*",
        theme: "dxkb-light",
        ruleId: "aria-command-name",
        maxNodes: 99,
        scanned: true,
      },
      {
        route: "*",
        theme: "dxkb-dark",
        ruleId: "color-contrast",
        maxNodes: 30,
        scanned: true,
      },
      {
        route: "organisms-viruses",
        theme: "dxkb-dark",
        ruleId: "color-contrast",
        maxNodes: 110,
        scanned: false,
      },
    ]);
    expect(maxNodesOf(updated, "*", "dxkb-light", "aria-command-name")).toBe(99);
    expect(maxNodesOf(updated, "organisms-viruses", "dxkb-dark", "color-contrast")).toBe(110);
  });
});
