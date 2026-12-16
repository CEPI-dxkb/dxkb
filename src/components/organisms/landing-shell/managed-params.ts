import {
  toSearchParamsRecord,
  unionCollectionManagedParamNames,
  type CollectionStateOptions,
} from "@/lib/views/collection-state";

/**
 * The URL params the organism tabs own, in a form that crosses the server-to-client
 * boundary: plain strings and a boolean. `OrganismLandingShell` (a Server Component)
 * builds it from every tab's collection options, so the client shell never imports
 * a view module (each `*CollectionOptions` is built from the view's `fields.ts`,
 * which brings its datafields map and zod into the first load).
 */
export interface ManagedParams {
  /** Every tab's `friendlyFilters` names, each once. */
  friendlyFilters: readonly string[];
  /** Some tab reads a legacy `filter=<rql>` param (`CollectionStateOptions.legacyRqlFilter`). */
  legacyRqlFilter: boolean;
}

/** Server side: the flat union of the options objects' friendly filters, and whether any reads a legacy rql filter. */
export function managedParamsFor(
  optionsList: readonly CollectionStateOptions[],
): ManagedParams {
  return {
    friendlyFilters: [
      ...new Set(optionsList.flatMap((options) => options.friendlyFilters ?? [])),
    ],
    legacyRqlFilter: optionsList.some(
      (options) => options.legacyRqlFilter === true,
    ),
  };
}

/**
 * Client side: deletes the params the tabs own, so a tab switch leaves none of
 * the leaving tab's state to reactivate in a view that recognizes the same key.
 * "Managed" is still defined by `collectionManagedParamNames` (the shared params,
 * the friendly filters, and `filter` while it holds a legacy rql), which this
 * reads through an options object that has only the two fields it looks at.
 */
export function deleteManagedParams(
  params: URLSearchParams,
  managed: ManagedParams,
): void {
  const names = unionCollectionManagedParamNames(toSearchParamsRecord(params), [
    {
      defaultSort: "unsorted",
      sortAllowlist: ["unsorted"],
      friendlyFilters: managed.friendlyFilters,
      legacyRqlFilter: managed.legacyRqlFilter,
    },
  ]);
  for (const name of names) {
    params.delete(name);
  }
}
