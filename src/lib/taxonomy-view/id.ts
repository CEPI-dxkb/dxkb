import { positiveIntegerIdPattern } from "@/lib/data-api/limits";

export function isTaxonId(value: unknown): value is string {
  return typeof value === "string" && positiveIntegerIdPattern.test(value);
}
