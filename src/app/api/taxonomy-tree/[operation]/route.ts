import { DataApiValidationError } from "@/lib/data-api/resources";
import { dataOperationRoute } from "@/lib/data-api/route-guards";
import { maxRqlInValues } from "@/lib/data-api/rql";
import {
  readTaxonChildCounts,
  readTaxonChildren,
} from "@/lib/data-api/taxonomy-tree";
import { formatInteger } from "@/lib/number-format";

/** Positive integers of at most 15 digits (a safe JS integer), which lets the RQL clauses interpolate the id without `validateRql`. */
function parseParentId(value: string | null): number {
  if (value === null || !/^\d{1,15}$/.test(value) || Number(value) <= 0) {
    throw new DataApiValidationError("parentId must be a positive integer.");
  }
  return Number(value);
}

/** Dedicated boundary for the Taxa Tree, not a generic data operation: its 50,000-row child range and `facet_counts` header read must not leak into generic collection and export validation. */
export const GET = dataOperationRoute({
  label: "Taxa Tree",
  unsupportedLabel: "taxonomy tree",
  rateLimitLabel: "taxonomy",
  scope: "taxonomy-tree",
  operations: ["children", "child-counts"],
  rateLimits: { children: 120, "child-counts": 120 },
  read: async (operation, request, dataRepository) => {
    const params = request.nextUrl.searchParams;
    if (operation === "children") {
      const parentId = parseParentId(params.get("parentId"));
      return readTaxonChildren(await dataRepository(), parentId, request.signal);
    }
    const parentIds = params.getAll("parentId").map(parseParentId);
    if (parentIds.length === 0) {
      throw new DataApiValidationError("At least one parentId is required.");
    }
    if (parentIds.length > maxRqlInValues) {
      throw new DataApiValidationError(
        `Child counts are limited to ${formatInteger(maxRqlInValues)} parents per request.`,
      );
    }
    return readTaxonChildCounts(await dataRepository(), parentIds, request.signal);
  },
});
