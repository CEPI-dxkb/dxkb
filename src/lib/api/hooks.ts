"use client";

import {
  useQuery,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { ApiCallError } from "./types";

export function useApiQuery<TData>(
  options: Omit<UseQueryOptions<TData, ApiCallError>, "throwOnError">,
): UseQueryResult<TData, ApiCallError> {
  return useQuery<TData, ApiCallError>(options);
}
