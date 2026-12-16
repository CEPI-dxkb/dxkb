"use client";

import { createContext, useContext } from "react";

/**
 * How a `CollectionToolbar` sits in its page: `default` is the usual toolbar row, and
 * `besideViewSwitch` shares its line with a view switch pinned at its start by a
 * `view-switch-host` ancestor. A context, not a prop: the Interactions Table's toolbar is built
 * three components down (`ResourceChildCollection` to `ResourceFilterBar`).
 */
export type CollectionToolbarLayout = "default" | "besideViewSwitch";

interface CollectionToolbarLayoutOptions {
  /** Whether the row reserves the start a view switch covers (`GridToolbar besideViewSwitch`). */
  besideViewSwitch: boolean;
  /**
   * Whether a collection's "Could not complete action" alert follows the toolbar instead of
   * leading the collection. A switch pinned at the top-left of the page would cover an alert
   * above the toolbar.
   */
  actionErrorBelowToolbar: boolean;
}

export const collectionToolbarLayouts: Record<
  CollectionToolbarLayout,
  CollectionToolbarLayoutOptions
> = {
  default: { besideViewSwitch: false, actionErrorBelowToolbar: false },
  besideViewSwitch: { besideViewSwitch: true, actionErrorBelowToolbar: true },
};

const CollectionToolbarLayoutContext =
  createContext<CollectionToolbarLayout>("default");

/** Lays out every collection toolbar below it; the Interactions shell wraps its two subviews. */
export const CollectionToolbarLayoutProvider =
  CollectionToolbarLayoutContext.Provider;

export function useCollectionToolbarLayout(): CollectionToolbarLayoutOptions {
  return collectionToolbarLayouts[useContext(CollectionToolbarLayoutContext)];
}
