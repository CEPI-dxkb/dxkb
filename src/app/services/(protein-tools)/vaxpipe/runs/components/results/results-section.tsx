import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";

/**
 * A finished run's results. A placeholder until the results shell lands
 * (DXKBCORE-431 Task 11), which replaces this body and keeps the `{ run }`
 * props the run page mounts it with.
 */
export function ResultsSection(_props: { run: VaxpipeRunSummary }) {
  return null;
}
