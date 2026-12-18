import type { EntityViewTab } from "@/components/views/entity-view-shell";
import { parseTabParam } from "@/lib/views/search-params";

const epitopeTabKeys = ["overview", "assays"] as const;
export type EpitopeTab = (typeof epitopeTabKeys)[number];

export function parseEpitopeTab(
  value: string | string[] | undefined,
): EpitopeTab {
  return parseTabParam(value, epitopeTabKeys, "overview");
}

export const epitopeTabs: readonly EntityViewTab<EpitopeTab>[] = [
  { key: "overview", label: "Overview" },
  { key: "assays", label: "Assays" },
];
