import { act, fireEvent, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import {
  fixtureName,
  readBranchFixture,
  readFixture,
  type FixtureKind,
} from "@/lib/vaxpipe/results/__tests__/fixtures";
import {
  assembleBranch,
  type BranchResult,
  type BranchResultStatus,
  type ResultFileRead,
} from "@/lib/vaxpipe/results/branch";
import type {
  BranchFiles,
  ResultFile,
  ResultsManifest,
  VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";
import { server } from "@/test-helpers/msw-server";

import { runId } from "../../__tests__/run-test-data";

let focusFollowedMouse = false;

/**
 * jsdom 31 matches `:focus-visible` for every focus, so this decides it by the
 * input before the focus, as a browser does. A mark shows its ring and tooltip
 * only for a key press's focus.
 */
function stubFocusVisible(followedMouse: boolean): void {
  focusFollowedMouse = followedMouse;
  const matches = Reflect.get(Element.prototype, "matches") as (
    this: Element,
    selector: string,
  ) => boolean;
  if (vi.isMockFunction(matches)) return;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (
    this: Element,
    selector: string,
  ) {
    if (selector !== ":focus-visible") return matches.call(this, selector);
    return matches.call(this, ":focus") && !focusFollowedMouse;
  });
}

/** Focuses `element` the way a Tab does. */
export function focusWithKeyboard(element: HTMLElement): void {
  stubFocusVisible(false);
  fireEvent.keyDown(element.ownerDocument.body, { key: "Tab" });
  act(() => {
    element.focus();
  });
}

/** A chart's own tooltip (`ChartTooltip`). It is hidden from assistive technology, so it is not found by role. */
export function chartTooltip(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="chart-tooltip"]');
}

/** Waits for a chart's tooltip to be shown. */
export function findChartTooltip(): Promise<HTMLElement> {
  return waitFor(() => {
    const tooltip = chartTooltip();
    if (tooltip === null) throw new Error("No chart tooltip is shown");
    return tooltip;
  });
}

/** Focuses `element` the way a click does: a press of the mouse, then the focus it gives. */
export function focusWithMouse(element: HTMLElement): void {
  stubFocusVisible(true);
  fireEvent.mouseDown(element);
  act(() => {
    element.focus();
  });
}

export const resultsUrl = `/api/vaxpipe/submissions/${runId}/results`;
/** The run's own output folder (`runSummary().outputDestination`, without `ws://`). */
export const outputFolder = "/e2e@bvbrc/home/Vaxpipe/sample-a";

const kinds: readonly FixtureKind[] = ["frequency", "summary", "samples"];

/** A delivered 3ft7 fixture file; its size is the fixture's real one, so the read is not "short". */
export function resultFile(
  branch: VaxpipeBranch,
  kind: FixtureKind,
  sizeBytes: number | null = Buffer.byteLength(
    readFixture(fixtureName(branch, kind)),
  ),
): ResultFile {
  const basename = fixtureName(branch, kind);
  return { path: `${outputFolder}/${basename}`, basename, sizeBytes };
}

export function branchFiles(branch: VaxpipeBranch): BranchFiles {
  return {
    branch,
    frequency: resultFile(branch, "frequency"),
    energySummary: resultFile(branch, "summary"),
    energySamples: resultFile(branch, "samples"),
  };
}

/** A usable manifest for these branches (in this order), each with its three files. */
export function manifestOf(
  branches: readonly VaxpipeBranch[] = ["esm", "pmpnn"],
  overrides: Partial<ResultsManifest> = {},
): ResultsManifest {
  return {
    submissionId: runId,
    sample: "sample-a",
    chain: "A",
    variants: [...branches],
    folderPath: outputFolder,
    branches: branches.map(branchFiles),
    structure: null,
    problems: [],
    parameters: [
      { label: "Sample", value: "sample-a" },
      { label: "Nstruct", value: "20" },
      { label: "Mutation list mode", value: "top_n" },
    ],
    ...overrides,
  };
}

/** A branch whose three 3ft7 files are read and joined, as `useVaxpipeResults` would hand it over. */
export function readyBranch(branch: VaxpipeBranch): BranchResult {
  const read = (kind: FixtureKind): ResultFileRead => ({
    file: resultFile(branch, kind),
    status: "ready",
    text: readBranchFixture(branch, kind),
  });
  return assembleBranch(branch, {
    frequency: read("frequency"),
    energySummary: read("summary"),
    energySamples: read("samples"),
  });
}

/** A branch with no rows to show: still loading, failed, malformed or not delivered. */
export function branchWithoutRows(
  branch: VaxpipeBranch,
  status: Exclude<BranchResultStatus, "ready">,
  error: string | null = null,
): BranchResult {
  return { branch, status, rows: [], quartilesRecomputed: false, error };
}

/** The file names of every file `branches` have. */
export function fixtureNamesOf(branches: readonly VaxpipeBranch[]): string[] {
  return branches.flatMap((branch) =>
    kinds.map((kind) => fixtureName(branch, kind)),
  );
}

/** Answers the results route with `manifest` (or a failure) and counts its reads. */
export function serveManifest(
  answer: ResultsManifest | (() => Response) = manifestOf(),
) {
  const counter = { calls: 0 };
  server.use(
    http.get(resultsUrl, () => {
      counter.calls += 1;
      return typeof answer === "function"
        ? answer()
        : HttpResponse.json(answer);
    }),
  );
  return counter;
}

interface ServeFilesOptions {
  /** Answers a request itself, by file name and how many times it has been asked; `null` serves the fixture. */
  override?: (basename: string, count: number) => Response | null;
}

/** Serves the 3ft7 fixtures from the preview route and counts each file's requests. */
export function serveResultFiles({ override }: ServeFilesOptions = {}) {
  const counts = new Map<string, number>();
  server.use(
    http.get("/api/workspace/preview/*", ({ request }) => {
      const basename = decodeURIComponent(
        new URL(request.url).pathname.split("/").pop() ?? "",
      );
      const count = (counts.get(basename) ?? 0) + 1;
      counts.set(basename, count);
      return (
        override?.(basename, count) ?? new HttpResponse(readFixture(basename))
      );
    }),
  );
  return counts;
}

export function failure(status: number, error: string) {
  return HttpResponse.json({ error, code: "upstream" }, { status });
}
