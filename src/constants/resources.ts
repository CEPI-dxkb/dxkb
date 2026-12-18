import { resourceIds } from "@/lib/data-api/resource-ids";

const resourceIdField: Record<string, string> = {
  ...resourceIds,
  "similar-genome-finder-results": "genome_id",
};

export function getIdField(resource: string): string {
  return resourceIdField[resource] ?? "id";
}
