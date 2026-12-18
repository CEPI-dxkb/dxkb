import { isDataApiIdentifier } from "@/lib/data-api/limits";

export const isFeatureId = isDataApiIdentifier;

export function isPatricFeatureId(value: string): boolean {
  return /^fig\|.+/.test(value);
}
