import {
  isDataApiIdentifier,
  positiveIntegerIdPattern,
} from "@/lib/data-api/limits";

export function isExperimentId(value: string): boolean {
  return isDataApiIdentifier(value) && positiveIntegerIdPattern.test(value);
}
