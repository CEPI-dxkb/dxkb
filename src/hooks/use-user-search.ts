"use client";

import { apiGet } from "@/lib/api/client";
import { useApiQuery } from "@/lib/api/hooks";
import {
  userSearchMinLength,
  type UserSearchResponse,
} from "@/lib/users/user-search";

/** Users whose id or name starts with `text`, enabled from `userSearchMinLength` trimmed characters; the caller debounces typing. */
export function useUserSearch(text: string) {
  const trimmed = text.trim();
  return useApiQuery<UserSearchResponse>({
    queryKey: ["users", "search", trimmed],
    queryFn: ({ signal }) =>
      apiGet<UserSearchResponse>("/api/users/search", { q: trimmed }, { signal }),
    enabled: trimmed.length >= userSearchMinLength,
    staleTime: 60_000,
  });
}
