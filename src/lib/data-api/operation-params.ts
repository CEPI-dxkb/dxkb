import "server-only";

import { isGenomeId } from "@/lib/genome-view/schema";
import { DataApiValidationError } from "./resources";

export function requiredParam(params: URLSearchParams, name: string): string {
  const value = params.get(name);
  if (value === null || value === "") {
    throw new DataApiValidationError(`${name} is required.`);
  }
  return value;
}

export function parseGenomeIdParam(params: URLSearchParams): string {
  const value = requiredParam(params, "genomeId");
  if (!isGenomeId(value)) {
    throw new DataApiValidationError(
      "genomeId must be a genome id such as 83332.12.",
    );
  }
  return value;
}
