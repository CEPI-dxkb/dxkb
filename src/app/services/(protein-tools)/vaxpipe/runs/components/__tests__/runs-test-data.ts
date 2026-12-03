import type { VaxpipeRunListItem } from "@/lib/vaxpipe/gowe-types";

export const runsUrl = "/api/vaxpipe/submissions";

export function listItem(
  overrides: Partial<VaxpipeRunListItem> = {},
): VaxpipeRunListItem {
  return {
    id: "sub_a",
    state: "COMPLETED",
    sample: "sample-a",
    outputName: null,
    workflowName: "vaxpipe",
    createdAt: "2026-12-02T10:00:00Z",
    completedAt: "2026-12-02T10:07:00Z",
    ...overrides,
  };
}
