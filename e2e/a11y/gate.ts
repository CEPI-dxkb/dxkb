export type Impact = "minor" | "moderate" | "serious" | "critical";
export type GateDecision = "block" | "warn";

export interface Violation {
  id: string;
  impact?: string | null;
  tags: string[];
  help: string;
  nodes: { target: unknown[] }[];
}

// WCAG 2.1AA (blocking tier) + best-practice + 2.2AA (warn tier);
// experimental excluded.
const coreTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const extraTags = ["best-practice", "wcag22aa"];
export const allAxeTags = [...coreTags, ...extraTags];

const coreTagSet = new Set(coreTags);

function isCoreTier(violation: Violation): boolean {
  return violation.tags.some((t) => coreTagSet.has(t));
}

/**
 * Blocks when tier is core and impact is moderate or worse, or when impact is
 * critical in any tier; otherwise warns.
 */
export function classify(violation: Violation): GateDecision {
  const impact = violation.impact as Impact | null | undefined;
  if (impact === "critical") return "block";
  if (isCoreTier(violation) && (impact === "moderate" || impact === "serious")) return "block";
  return "warn";
}

export function partition(violations: Violation[]): {
  blocking: Violation[];
  warnings: Violation[];
} {
  const blocking: Violation[] = [];
  const warnings: Violation[] = [];
  for (const v of violations) {
    if (classify(v) === "block") {
      blocking.push(v);
    } else {
      warnings.push(v);
    }
  }
  return { blocking, warnings };
}
