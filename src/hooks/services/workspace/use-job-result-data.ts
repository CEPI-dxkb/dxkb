"use client";

import { getJobResultDotPath } from "@/lib/services/workspace/helpers";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";

interface UseJobResultDataOptions {
  resolvedJobMeta: ResolvedPathObject | null | undefined;
}

export function useJobResultData({ resolvedJobMeta }: UseJobResultDataOptions) {
  const dotPath =
    resolvedJobMeta != null ? getJobResultDotPath(resolvedJobMeta) : "";

  return { dotPath };
}
