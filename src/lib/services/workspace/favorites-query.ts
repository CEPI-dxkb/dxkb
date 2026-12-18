import { queryOptions } from "@tanstack/react-query";
import { loadFavorites } from "./favorites";
import { workspaceQueryKeys } from "./workspace-query-keys";

export function workspaceFavoritesQuery(userRoot: string) {
  return queryOptions({
    queryKey: workspaceQueryKeys.favorites(userRoot),
    queryFn: () => loadFavorites(userRoot),
    staleTime: 2 * 60 * 1000,
  });
}
