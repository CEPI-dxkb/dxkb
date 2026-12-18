import type { EntityViewTab } from "@/components/views/entity-view-shell";
import { parseTabParam } from "@/lib/views/search-params";

const experimentTabKeys = ["overview", "biosets"] as const;
export type ExperimentTab = (typeof experimentTabKeys)[number];

const experimentCollectionTabKeys = ["experiments", "biosets"] as const;
export type ExperimentCollectionTab = (typeof experimentCollectionTabKeys)[number];

export function parseExperimentCollectionTab(
  value: string | string[] | undefined,
): ExperimentCollectionTab {
  return parseTabParam(value, experimentCollectionTabKeys, "experiments");
}

export function parseExperimentTab(
  value: string | string[] | undefined,
): ExperimentTab {
  return parseTabParam(value, experimentTabKeys, "overview");
}

export const experimentTabs: readonly EntityViewTab<ExperimentTab>[] = [
  { key: "overview", label: "Overview" },
  { key: "biosets", label: "Biosets" },
];
