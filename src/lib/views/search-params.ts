import { toQueryString } from "@/lib/url";
import type { SearchParamsRecord } from "./rql";

export function firstSearchParam(
  params: SearchParamsRecord | undefined,
  key: string,
): string | undefined {
  const value = params?.[key];
  return Array.isArray(value) ? value[0] : value;
}

export function parseTabParam<T extends string>(
  value: string | string[] | undefined,
  keys: readonly T[],
  fallback: T,
  legacy?: Partial<Record<string, T>>,
): T {
  const raw = Array.isArray(value) ? value[0] : value;
  const tab = raw === undefined ? undefined : (legacy?.[raw] ?? raw);
  return keys.find((key) => key === tab) ?? fallback;
}

export function canonicalizeMemberTabQuery(
  params: SearchParamsRecord,
  activeTab: string,
  defaultTab = "overview",
): string | null {
  const requestedTab = firstSearchParam(params, "tab");
  const canonicalTab = activeTab === defaultTab ? undefined : activeTab;
  if (requestedTab === canonicalTab && !Array.isArray(params.tab)) return null;

  const next = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (name === "tab" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      next.append(name, item);
    }
  }
  if (canonicalTab) next.set("tab", canonicalTab);
  return toQueryString(next);
}
