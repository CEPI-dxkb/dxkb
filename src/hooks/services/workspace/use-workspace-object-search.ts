"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import {
  toWorkspaceObject,
  type WorkspaceItem,
} from "@/lib/services/workspace/domain";
import type { WorkspaceObject } from "@/lib/services/workspace/types";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";

export interface UseWorkspaceObjectSearchOptions {
  username: string;
  path?: string;
  /** Sent as the listing's type filter; each distinct type set is its own query. */
  types?: string[];
  autoLoad?: boolean;
  excludeHidden?: boolean;
}

export interface UseWorkspaceObjectSearchReturn {
  items: WorkspaceItem[];
  objects: WorkspaceObject[];
  filteredItems: WorkspaceItem[];
  filteredObjects: WorkspaceObject[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  search: (query: string) => void;
  clearSearch: () => void;
  /** Keeps a failure on screen, with `loading` set, until the new answer arrives. */
  refresh: () => void;
}

const emptyItems: WorkspaceItem[] = [];

export function assertUniqueWorkspaceObjectPaths(
  items: WorkspaceItem[],
): WorkspaceItem[] {
  const paths = new Set<string>();
  for (const item of items) {
    if (!item.path) {
      throw new Error(
        `Workspace search returned an object without a path: ${item.id}`,
      );
    }
    if (paths.has(item.path)) {
      throw new Error(
        `Workspace search returned duplicate object path: ${item.path}`,
      );
    }
    paths.add(item.path);
  }
  return items;
}

/** Name matches first, then path-only ones, shortest first so a typed full path tops longer paths holding it. */
function matchingItems(items: WorkspaceItem[], term: string): WorkspaceItem[] {
  const byName: WorkspaceItem[] = [];
  const byPath: WorkspaceItem[] = [];
  // Every path holds the username and home, so only a term with a slash is matched against them.
  const wholePath = term.includes("/");
  for (const item of items) {
    if (item.name.toLowerCase().includes(term)) {
      byName.push(item);
      continue;
    }
    const path = item.path.toLowerCase();
    const from = wholePath ? 0 : path.indexOf("/home/") + "/home/".length;
    if (path.includes(term, from)) byPath.push(item);
  }
  return [
    ...byName,
    ...byPath.toSorted((first, second) => first.path.length - second.path.length),
  ];
}

export function useWorkspaceObjectSearch({
  username,
  path = "/home/",
  types,
  autoLoad = true,
  excludeHidden = false,
}: UseWorkspaceObjectSearchOptions): UseWorkspaceObjectSearchReturn {
  const repository = useWorkspaceRepository("authenticated");
  const [searchQuery, setSearchQuery] = useState("");

  // No types or an empty list share the untyped query, so the request must send no filter.
  const typeFilter = types?.length ? types : undefined;
  const typesKey = typeFilter ? JSON.stringify([...typeFilter].sort()) : "";

  const query = useQuery<WorkspaceItem[]>({
    queryKey: workspaceQueryKeys.search(
      username,
      path,
      typesKey,
      excludeHidden,
    ),
    queryFn: async () =>
      assertUniqueWorkspaceObjectPaths(
        await repository.searchObjects({
          username,
          path,
          types: typeFilter,
          excludeHidden,
        }),
      ),
    enabled: autoLoad && !!username,
    staleTime: 5 * 60 * 1000,
  });
  const retry = useRetryKeepingError(
    query,
    `${username}\n${path}\n${typesKey}\n${String(excludeHidden)}`,
  );

  const items = query.data ?? emptyItems;
  const objects = items.map(toWorkspaceObject);
  const term = searchQuery.trim().toLowerCase();
  const filteredItems = term ? matchingItems(items, term) : items;
  const filteredObjects = filteredItems.map(toWorkspaceObject);

  const search = (q: string) => {
    setSearchQuery(q);
  };
  const clearSearch = () => {
    setSearchQuery("");
  };

  return {
    items,
    objects,
    filteredItems,
    filteredObjects,
    loading: query.isLoading || query.isRefetching,
    error: retry.error instanceof Error ? retry.error.message : null,
    searchQuery,
    setSearchQuery,
    search,
    clearSearch,
    refresh: retry.retry,
  };
}
