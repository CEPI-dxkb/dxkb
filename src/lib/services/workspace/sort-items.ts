import type { WorkspaceSortConfig } from "@/types/workspace-browser";
import type { WorkspaceItem } from "./domain";
import { ownerDisplayName } from "./helpers";
import { workspaceTypeName } from "./type-names";
import { isFolderType } from "./utils";

// Apart from `helpers.ts` so the type names (`type-names.ts`) stay out of the first load of the
// pages that reach `helpers.ts` only for `formatDate` and `namedObjectConfirmation`.

// Hoisted collators: options passed to localeCompare build an ICU collator per
// call.
const nameBaseCollator = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});
const nameCaseCollator = new Intl.Collator(undefined, {
  caseFirst: "upper",
  numeric: true,
});

/**
 * Sorts a folder's items, folders first. Owner sorts by the text the Owner column shows
 * (`ownerDisplayName`: "me" for `currentOwnerId`'s items), then by the raw id.
 */
export function sortItems(
  items: WorkspaceItem[],
  sort: WorkspaceSortConfig,
  currentOwnerId?: string,
): WorkspaceItem[] {
  return [...items].sort((a, b) => {
    const aIsFolder = isFolderType(a.type);
    const bIsFolder = isFolderType(b.type);

    if (aIsFolder !== bIsFolder) return aIsFolder ? -1 : 1;

    let comparison = 0;
    switch (sort.field) {
      case "name": {
        // Text-starting names sort before digit-starting names, matching
        // BV-BRC's default workspace sort.
        const aDigit = /^\d/.test(a.name);
        const bDigit = /^\d/.test(b.name);
        if (aDigit !== bDigit) {
          comparison = aDigit ? 1 : -1;
        } else {
          // Case-insensitive natural order, with uppercase before lowercase as
          // tiebreaker.
          comparison =
            nameBaseCollator.compare(a.name, b.name) ||
            nameCaseCollator.compare(a.name, b.name);
        }
        break;
      }
      case "size":
        comparison = a.size - b.size;
        break;
      case "ownerId": {
        const aOwner = a.ownerId ?? "";
        const bOwner = b.ownerId ?? "";
        comparison =
          ownerDisplayName(aOwner, currentOwnerId).localeCompare(
            ownerDisplayName(bOwner, currentOwnerId),
          ) || aOwner.localeCompare(bOwner);
        break;
      }
      case "createdAt":
        comparison = (a.timestamp ?? 0) - (b.timestamp ?? 0);
        break;
      case "type":
        // By the name the Type column shows (and the Type filter lists), not the backend id;
        // two ids with one name ("doc", "docx") fall back to the id, so the order is stable.
        comparison =
          workspaceTypeName(a.type).localeCompare(workspaceTypeName(b.type)) ||
          a.type.localeCompare(b.type);
        break;
      default:
        comparison = 0;
    }

    return sort.direction === "asc" ? comparison : -comparison;
  });
}
