import * as fs from "fs";
import { pathToFileURL } from "node:url";
import { a11ySummaryPath, type ScanRecord } from "../a11y/report";

const baselinePath = "e2e/a11y/baseline.generated.ts";
const headroom = 5;

/** One `maxNodes` entry of `baseline.generated.ts`. */
export interface BaselineEntryRef {
  route: string;
  theme: string;
  ruleId: string;
  maxNodes: number;
}

/**
 * Walks the generated file's `route → theme → rule` lines. `onEntry` returns
 * a new `maxNodes` for an entry, or `undefined` to keep its line as it is.
 */
function mapEntries(
  source: string,
  onEntry: (entry: BaselineEntryRef) => number | undefined,
): string {
  let currentRoute: string | null = null;
  let currentTheme: string | null = null;

  return source
    .split("\n")
    .map((line) => {
      if (/^ {2}\},?/.test(line)) {
        currentRoute = null;
        currentTheme = null;
        return line;
      }
      if (/^ {4}\},?/.test(line)) {
        currentTheme = null;
        return line;
      }
      const routeMatch = line.match(/^ {2}"([^"]+)":\s*\{/);
      if (routeMatch) {
        currentRoute = routeMatch[1];
        return line;
      }
      const themeMatch = line.match(/^ {4}"(dxkb-[^"]+)":\s*\{/);
      if (themeMatch) {
        currentTheme = themeMatch[1];
        return line;
      }
      const ruleMatch = line.match(
        /^( {6}"([^"]+)":\s*\{\s*maxNodes:\s*)(\d+)(.*)/,
      );
      if (ruleMatch && currentRoute && currentTheme) {
        const [, prefix, ruleId, oldStr, suffix] = ruleMatch;
        const newMax = onEntry({
          route: currentRoute,
          theme: currentTheme,
          ruleId,
          maxNodes: Number(oldStr),
        });
        if (newMax !== undefined) return `${prefix}${String(newMax)}${suffix}`;
      }
      return line;
    })
    .join("\n");
}

export function listBaselineEntries(source: string): BaselineEntryRef[] {
  const entries: BaselineEntryRef[] = [];
  mapEntries(source, (entry) => {
    entries.push(entry);
    return undefined;
  });
  return entries;
}

export interface Observations {
  /** Most nodes per `route::theme::rule`, for routes with their own entry. */
  routeObs: Map<string, number>;
  /** Most nodes per `theme::rule`, for routes the `"*"` entry governs. */
  wildcardObs: Map<string, number>;
}

/**
 * Observes only baseline-suppressed violations: observing `blocking` would
 * raise `maxNodes` to absorb unbaselined regressions. Each one counts toward
 * the entry that suppressed it, the route's own or else `"*"` (as
 * `lookupEntry` in `baseline.ts` picks), so one route's own allowance never
 * widens `"*"` for every other route.
 */
export function buildObservedMaps(
  records: ScanRecord[],
  entries: BaselineEntryRef[],
): Observations {
  const ownEntries = new Set(
    entries
      .filter((e) => e.route !== "*")
      .map((e) => `${e.route}::${e.theme}::${e.ruleId}`),
  );
  const routeObs = new Map<string, number>();
  const wildcardObs = new Map<string, number>();

  for (const r of records) {
    for (const v of r.suppressed) {
      if (v.impact === "critical") continue;
      const count = v.nodes.length;
      const routeKey = `${r.route}::${r.theme}::${v.id}`;
      if (ownEntries.has(routeKey)) {
        routeObs.set(routeKey, Math.max(routeObs.get(routeKey) ?? 0, count));
      } else {
        const key = `${r.theme}::${v.id}`;
        wildcardObs.set(key, Math.max(wildcardObs.get(key) ?? 0, count));
      }
    }
  }

  return { routeObs, wildcardObs };
}

function observedFor(
  entry: BaselineEntryRef,
  { routeObs, wildcardObs }: Observations,
): number | undefined {
  return entry.route === "*"
    ? wildcardObs.get(`${entry.theme}::${entry.ruleId}`)
    : routeObs.get(`${entry.route}::${entry.theme}::${entry.ruleId}`);
}

/**
 * Sets each observed entry to its count plus headroom. An entry nothing
 * matched keeps its value: `findUnobservedEntries` reports it instead.
 */
export function updateBaseline(
  source: string,
  observations: Observations,
): { updated: string; changes: string[] } {
  const changes: string[] = [];
  const updated = mapEntries(source, (entry) => {
    const observed = observedFor(entry, observations);
    if (observed === undefined) return undefined;
    const newMax = observed + headroom;
    if (newMax === entry.maxNodes) return undefined;
    changes.push(
      `${entry.route}/${entry.theme}/${entry.ruleId}: ${String(entry.maxNodes)} → ${String(newMax)}`,
    );
    return newMax;
  });
  return { updated, changes };
}

export interface UnobservedEntry extends BaselineEntryRef {
  /** False when the run never scanned this entry's route (or, for `"*"`, any route) in its theme. */
  scanned: boolean;
}

/**
 * Entries that suppressed nothing in this run. A stale one would otherwise
 * stay armed for good, so they are listed for a person to review; a run that
 * skipped an entry's route (a partial run, or a key another spec scans) says
 * so rather than calling the entry stale.
 */
export function findUnobservedEntries(
  entries: BaselineEntryRef[],
  observations: Observations,
  records: ScanRecord[],
): UnobservedEntry[] {
  return entries
    .filter((entry) => observedFor(entry, observations) === undefined)
    .map((entry) => ({
      ...entry,
      scanned: records.some(
        (r) =>
          r.theme === entry.theme &&
          (entry.route === "*" || r.route === entry.route),
      ),
    }));
}

function main(): void {
  if (!fs.existsSync(a11ySummaryPath)) {
    console.error(`${a11ySummaryPath} not found — run pnpm a11y:routes first.`);
    process.exit(1);
  }

  const records: ScanRecord[] = JSON.parse(fs.readFileSync(a11ySummaryPath, "utf8")) as ScanRecord[];
  const source = fs.readFileSync(baselinePath, "utf8");

  const entries = listBaselineEntries(source);
  const observations = buildObservedMaps(records, entries);
  const unobserved = findUnobservedEntries(entries, observations, records);
  if (unobserved.length > 0) {
    console.log(
      `${String(unobserved.length)} baseline entries suppressed nothing in this run; remove the stale ones by hand:`,
    );
    for (const e of unobserved) {
      const note = e.scanned ? "" : " (not scanned in this run)";
      console.log(`  ${e.route}/${e.theme}/${e.ruleId}${note}`);
    }
  }

  const { updated, changes } = updateBaseline(source, observations);
  if (changes.length === 0) {
    console.log("baseline.generated.ts — no changes needed.");
    return;
  }

  for (const change of changes) console.log(`  ${change}`);
  fs.writeFileSync(baselinePath, updated);
  console.log(`\nbaseline.generated.ts updated (${String(changes.length)} change(s)).`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
