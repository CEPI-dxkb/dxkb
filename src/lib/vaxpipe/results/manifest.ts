import { asRecord, asString, normalizeRunState, sampleOf } from "../gowe-types";

import {
  branchLabels,
  branchOrder,
  type BranchFiles,
  type ResultFile,
  type ResultsManifest,
  type VaxpipeBranch,
} from "./types";
import { wsLocationToPath } from "./ws-location";

/**
 * Turns a GoWe submission record into the compact manifest the results page
 * needs, or into precise reasons why it cannot (`problems`). Never throws, and
 * never carries the raw `outputs` (about 1 MB a run) to the browser.
 *
 * ## Why the gate is strict
 *
 * A GoWe defect once returned a COMPLETED submission whose `outputs` was
 * silently null, so `state === "COMPLETED"` proves nothing. A run is usable
 * only when each of the three required outputs is a non-empty list of CWL File
 * objects that are non-empty and already delivered to the workspace (`ws://`;
 * GoWe's own file download is never used). Anything short of that is a
 * `problems` entry that the UI shows as an error, never as an empty chart.
 */

const outputSlots = [
  { key: "frequency_csvs", field: "frequency" },
  { key: "energy_summary_csvs", field: "energySummary" },
  { key: "energy_samples_csvs", field: "energySamples" },
] as const;

type SlotField = (typeof outputSlots)[number]["field"];

/**
 * `{branch}_{kind}.csv` at the end of a file name, after `_` or at its start,
 * whatever comes before (`${sample}_`, a renamed sample, nothing). The kind
 * and `.csv` are anchored to the end, so a sample like "esm_a" cannot be read
 * as a branch: the branch is the token right before the kind.
 */
const outputFileName = new RegExp(
  `(?:^|_)(${branchOrder.join("|")})_(?:frequency|energy_delta_by_mutation|energy_delta_samples)\\.csv$`,
);

const structureOutputKeys = [
  "relaxed_structure",
  "cleaned_structure",
  "renamed_structure",
];

/** A listed output that passed the shape checks. */
interface OutputEntry {
  /** Index in GoWe's list, which is ordered like `variants`. */
  index: number;
  basename: string;
  location: string;
  size: number;
}

function lastSegment(location: string): string {
  return location.split("/").filter(Boolean).pop() ?? location;
}

function branchOf(value: unknown): VaxpipeBranch | null {
  return branchOrder.find((branch) => branch === value) ?? null;
}

/** The recognised, de-duplicated branches of a `variants` list, in the order given. */
function readVariants(value: unknown): VaxpipeBranch[] | null {
  if (!Array.isArray(value)) return null;
  const variants: VaxpipeBranch[] = [];
  for (const item of value) {
    const branch = branchOf(item);
    if (branch !== null && !variants.includes(branch)) variants.push(branch);
  }
  return variants.length > 0 ? variants : null;
}

function describeState(state: unknown): string {
  return typeof state === "string" && state !== "" ? state : "missing";
}

function entryLabel(key: string, index: number, basename: string | null) {
  return basename === null
    ? `Required output \`${key}\` entry ${String(index + 1)}`
    : `Required output \`${key}\` entry ${String(index + 1)} (${basename})`;
}

/**
 * The entries of one output that are well-formed CWL Files, with a reason for
 * each one that is not. `null` slots keep the position of a bad entry.
 */
function readEntries(
  key: string,
  value: unknown[],
  problems: string[],
): (OutputEntry | null)[] {
  return value.map((item, index): OutputEntry | null => {
    const file = asRecord(item);
    if (file === null || file.class !== "File") {
      problems.push(
        `Required output \`${key}\` entry ${String(index + 1)} is not a File object.`,
      );
      return null;
    }
    const location = asString(file.location);
    const basename =
      asString(file.basename) ??
      (location === null ? null : lastSegment(location));
    if (location === null) {
      problems.push(`${entryLabel(key, index, basename)} has no location.`);
      return null;
    }
    const size = file.size;
    if (typeof size !== "number" || !Number.isFinite(size)) {
      problems.push(`${entryLabel(key, index, basename)} has no numeric size.`);
      return null;
    }
    if (size <= 0) {
      problems.push(
        size === 0
          ? `${basename ?? entryLabel(key, index, null)} is an empty file (listed in \`${key}\`).`
          : `${entryLabel(key, index, basename)} has an invalid size (${String(size)}).`,
      );
      return null;
    }
    return { index, basename: basename ?? location, location, size };
  });
}

/** The branch a file belongs to by name: `{branch}_{kind}.csv` at the end of it, whatever the prefix. */
function branchFromName(basename: string): VaxpipeBranch | null {
  return branchOf(outputFileName.exec(basename)?.[1]);
}

/**
 * Assigns a slot's delivered files to the submitted branches: by file name
 * first (`variants` order is the display order, not the list order), then by
 * position in GoWe's list, which `vaxpipe.cwl` orders like `variants`. The
 * first file to claim a branch keeps it, and any other file that lands on it
 * (the same name twice, or an unnamed file whose position is a branch a named
 * one holds) is a `problems` entry, not silently dropped.
 *
 * Position says nothing once the list is not one file per variant: with
 * variants esm, pmpnn, indes and files for esm and indes only, the second
 * file is indes, not ProteinMPNN. So the position fallback runs only when the
 * list is exactly as long as `variants`; otherwise a file whose name does not
 * say its branch is a `problems` entry, never a guess.
 */
function assignToBranches(
  key: string,
  entries: readonly (OutputEntry | null)[],
  variants: readonly VaxpipeBranch[],
  deliveredPath: (entry: OutputEntry) => string | null,
  problems: string[],
): Map<VaxpipeBranch, ResultFile> {
  const assigned = new Map<VaxpipeBranch, ResultFile>();
  const byName: (VaxpipeBranch | null)[] = entries.map((entry) =>
    entry === null ? null : branchFromName(entry.basename),
  );
  const unnamed = entries.filter(
    (entry, position): entry is OutputEntry =>
      entry !== null && byName[position] === null,
  );
  const byPosition = entries.length === variants.length;
  if (unnamed.length > 0 && !byPosition) {
    problems.push(
      `Required output \`${key}\` lists ${String(entries.length)} ${entries.length === 1 ? "file" : "files"} for ${String(variants.length)} design ${variants.length === 1 ? "method" : "methods"}, and ` +
        `${unnamed.map((entry) => entry.basename).join(", ")} ${unnamed.length === 1 ? "is" : "are"} not named after ${unnamed.length === 1 ? "its" : "their"} method, ` +
        "so the files cannot be matched to design branches.",
    );
  }
  const place = (entry: OutputEntry, branch: VaxpipeBranch | undefined) => {
    const path = deliveredPath(entry);
    // An undelivered file is already a problem of its own.
    if (branch === undefined || path === null) return;
    const claimed = assigned.get(branch);
    if (claimed !== undefined) {
      problems.push(
        `Required output \`${key}\` lists ${claimed.basename} and ${entry.basename} for the same design method (${branchLabels[branch]}), ` +
          "so the files cannot be matched to design branches.",
      );
      return;
    }
    assigned.set(branch, {
      path,
      basename: entry.basename,
      sizeBytes: entry.size,
    });
  };
  entries.forEach((entry, position) => {
    const branch = byName[position];
    if (entry !== null && branch !== null) place(entry, branch);
  });
  if (byPosition) {
    entries.forEach((entry, position) => {
      if (entry !== null && byName[position] === null) {
        place(entry, variants[position]);
      }
    });
  }
  return assigned;
}

function isPdbPath(path: string): boolean {
  return /\.(?:pdb|ent)$/i.test(path);
}

/**
 * The structure to draw the substitutions on. The submitted input comes first
 * because it is the file the user recognises; `inputs.structure` is never read
 * (GoWe rewrites it to a staging path). The run's own relaxed pose is the
 * fallback: it is delivered with the other outputs, so it is readable when the
 * submitted file is not a workspace path or not a PDB (`.pdb`/`.ent`), the
 * same check the outputs get.
 */
function readStructure(
  submitted: Record<string, unknown> | null,
  outputs: Record<string, unknown> | null,
): ResultsManifest["structure"] {
  const inputPath = wsLocationToPath(asRecord(submitted?.structure)?.location);
  if (inputPath !== null && isPdbPath(inputPath)) {
    return { path: inputPath, source: "input" };
  }
  for (const key of structureOutputKeys) {
    const value = outputs?.[key];
    const file = asRecord(Array.isArray(value) ? value[0] : value);
    const path = wsLocationToPath(file?.location);
    if (path !== null && isPdbPath(path)) return { path, source: "output" };
  }
  return null;
}

function primitiveText(value: unknown): string | null {
  if (typeof value === "string") return value.trim() === "" ? null : value;
  if (typeof value === "number")
    return Number.isFinite(value) ? String(value) : null;
  if (typeof value === "boolean") return String(value);
  return null;
}

/** A scalar, or a non-empty list of scalars joined with ", "; anything else is `null`. */
function scalarText(value: unknown): string | null {
  if (!Array.isArray(value)) return primitiveText(value);
  if (value.length === 0) return null;
  const parts = value.map(primitiveText);
  return parts.every((part) => part !== null) ? parts.join(", ") : null;
}

/** "mutation_list_mode" becomes "Mutation list mode". */
function parameterLabel(key: string): string {
  const words = key.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function readParameters(
  submitted: Record<string, unknown> | null,
): ResultsManifest["parameters"] {
  const parameters: ResultsManifest["parameters"] = [];
  for (const [key, value] of Object.entries(submitted ?? {})) {
    const text = scalarText(value);
    if (text !== null)
      parameters.push({ label: parameterLabel(key), value: text });
  }
  return parameters;
}

function emptyBranches(variants: readonly VaxpipeBranch[]): BranchFiles[] {
  return variants.map((branch) => ({
    branch,
    frequency: null,
    energySummary: null,
    energySamples: null,
  }));
}

export function buildResultsManifest(submissionRaw: unknown): ResultsManifest {
  const submission = asRecord(submissionRaw);
  if (submission === null) {
    return {
      submissionId: "",
      sample: null,
      chain: "A",
      variants: [...branchOrder],
      folderPath: null,
      branches: emptyBranches(branchOrder),
      structure: null,
      problems: ["There is no submission to read results from."],
      parameters: [],
    };
  }

  const submitted = asRecord(submission.submitted_inputs);
  const inputs = asRecord(submission.inputs);
  const sample = sampleOf(submission) ?? asString(submitted?.sample);
  const variants = readVariants(submitted?.variants) ??
    readVariants(inputs?.variants) ?? [...branchOrder];
  const outputs = asRecord(submission.outputs);

  const problems: string[] = [];
  if (normalizeRunState(submission.state) !== "COMPLETED") {
    problems.push(
      `Submission state is ${describeState(submission.state)}, not COMPLETED.`,
    );
  }

  const branches = emptyBranches(variants);
  if (submission.outputs === undefined || submission.outputs === null) {
    problems.push(
      "The submission reports no `outputs` at all. A COMPLETED run with a null " +
        "output map is a known GoWe failure mode: the run did not deliver results.",
    );
  } else if (outputs === null || Object.keys(outputs).length === 0) {
    problems.push("`outputs` is present but empty or not an object.");
  } else {
    // Every key is checked before any entry's shape, so a later slot's
    // missing key is reported ahead of an earlier slot's bad entry.
    const slotLists = outputSlots.flatMap(({ key, field }) => {
      const value = outputs[key];
      if (value === undefined || value === null) {
        problems.push(`Required output \`${key}\` is null or absent.`);
        return [];
      }
      const list: unknown[] = Array.isArray(value) ? value : [value];
      if (list.length === 0) {
        problems.push(
          `Required output \`${key}\` is an empty list: no branch produced one.`,
        );
        return [];
      }
      return [{ key, field, list }];
    });
    const slotEntries = slotLists.map(({ key, field, list }) => ({
      key,
      field,
      entries: readEntries(key, list, problems),
    }));

    // Delivery is judged after every entry's shape, so the reasons come in
    // the order: state, outputs, keys, entry shape, delivery.
    const delivered = new Map<OutputEntry, string>();
    for (const { entries } of slotEntries) {
      for (const entry of entries) {
        if (entry === null) continue;
        const path = wsLocationToPath(entry.location);
        if (path === null) {
          problems.push(
            `${entry.basename} has not been delivered to the workspace yet`,
          );
        } else {
          delivered.set(entry, path);
        }
      }
    }

    const filesByField = new Map<SlotField, Map<VaxpipeBranch, ResultFile>>();
    for (const { key, field, entries } of slotEntries) {
      filesByField.set(
        field,
        assignToBranches(
          key,
          entries,
          variants,
          (entry) => delivered.get(entry) ?? null,
          problems,
        ),
      );
    }
    for (const branch of branches) {
      for (const { field } of outputSlots) {
        branch[field] = filesByField.get(field)?.get(branch.branch) ?? null;
      }
    }

    const complete = branches.some(
      (branch) =>
        branch.frequency !== null &&
        branch.energySummary !== null &&
        branch.energySamples !== null,
    );
    if (problems.length === 0 && !complete) {
      problems.push(
        "No design method has all three result files (frequency, energy summary and energy samples).",
      );
    }
  }

  return {
    submissionId: asString(submission.id) ?? "",
    sample,
    chain: asString(submitted?.chain) ?? "A",
    variants,
    folderPath: wsLocationToPath(submission.output_destination),
    branches,
    structure: readStructure(submitted, outputs),
    problems,
    parameters: readParameters(submitted),
  };
}
