import { Check, CircleDashed, Copy, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  defaultVaxpipeFormValues,
  variantOptions,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import {
  formatCount,
  modelCountNote,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-utils";
import { cn } from "@/lib/utils";

import { BlockerList } from "./flow-controls";
import type { StageFlow } from "./use-stage-flow";
import { LicenceField, OutputFields } from "./vaxpipe-fields";
import { fileName, methodMeta, num } from "./vaxpipe-run";
import type { Stage } from "./vaxpipe-stages";

/**
 * The last step, in two columns: output and licence on the left; on the right a
 * plain-rows recap of the run (each row shows whether that step has been walked
 * through and jumps back to it), whatever is still missing before Submit, and a
 * note on what a run costs. Submit itself is the footer's button.
 */
export function ReviewStep({ flow }: { flow: StageFlow }) {
  const { page, run, complete, select } = flow;
  const { values, structure, counts } = run;
  const methods =
    values.variants.map((variant) => methodMeta[variant].short).join(", ") ||
    "none";
  const countNote = modelCountNote(values.control_mode);
  const customised =
    values.relax_seed !== defaultVaxpipeFormValues.relax_seed ||
    values.seed_offset !== defaultVaxpipeFormValues.seed_offset ||
    values.control_seed !== defaultVaxpipeFormValues.control_seed ||
    values.mutation_list_mode !== defaultVaxpipeFormValues.mutation_list_mode ||
    values.control_mode !== defaultVaxpipeFormValues.control_mode;

  const rows: { stage: Stage; label: string; value: React.ReactNode }[] = [
    {
      stage: "input",
      label: "Structure",
      value: structure.path
        ? `${fileName(structure.path)}${structure.facts ? ` · ${String(structure.facts.chains)} chains` : ""}`
        : "not chosen",
    },
    {
      stage: "sample",
      label: "Methods",
      value: (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {variantOptions.map((option) =>
            values.variants.includes(option.value) ? (
              <span key={option.value} className="flex items-center gap-1.5">
                <span
                  className={cn("size-2.5 rounded-full", methodMeta[option.value].dot)}
                />
                {methodMeta[option.value].short}
              </span>
            ) : null,
          )}
          <span className="text-muted-foreground">
            {num(values.iterations)} iterations each
          </span>
        </span>
      ),
    },
    {
      stage: "consensus",
      label: "Consensus",
      value: `Top ${num(values.mutations)} mutations per method`,
    },
    {
      stage: "energy",
      label: "Rosetta",
      value: `${num(values.nstruct)} structures per mutation${customised ? " · custom seeds or run modes" : ""}`,
    },
  ];

  function copySummary() {
    const text = [
      "Vaxpipe run",
      `Structure: ${structure.path ? fileName(structure.path) : "not chosen"}`,
      `Methods: ${methods}`,
      `Iterations ${num(values.iterations)} · mutations ${num(values.mutations)} · structures ${num(values.nstruct)}`,
      `Sampling jobs: ${counts ? formatCount(counts.samplingJobs) : "—"} · design + control models: ${counts ? formatCount(counts.designModels) : "—"}${countNote ? ` (${countNote})` : ""}`,
      `Output: ${values.output_path || "—"}/${values.output_file || "—"}`,
    ].join("\n");
    void navigator.clipboard.writeText(text).then(
      () => toast.success("Run summary copied"),
      () => toast.error("Could not copy the summary"),
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="space-y-5">
        <OutputFields page={page} />
        <LicenceField page={page} />
      </div>

      <div className="space-y-4">
      <section
        aria-label="Run summary"
        className="overflow-hidden rounded-xl border bg-background"
      >
        <div className="flex items-center justify-between gap-3 border-b bg-muted px-4 py-2">
          <h3 className="font-semibold">Run summary</h3>
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={copySummary}>
              <Copy data-icon="inline-start" />
              Copy
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                page.handleReset();
              }}
            >
              <RotateCcw data-icon="inline-start" />
              Start over
            </Button>
          </div>
        </div>
        <ul className="divide-y">
          {rows.map((row) => (
            <li
              key={row.stage}
              className="flex items-center gap-3 px-4 py-2 text-sm"
            >
              {complete[row.stage] ? (
                <Check
                  className="size-4 shrink-0 text-success"
                  aria-label="complete"
                />
              ) : (
                <CircleDashed
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-label="not reviewed yet"
                />
              )}
              <span className="w-24 shrink-0 font-medium">{row.label}</span>
              <span className="min-w-0 flex-1 truncate">{row.value}</span>
              <button
                type="button"
                onClick={() => {
                  select(row.stage);
                }}
                className="shrink-0 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {complete[row.stage] ? "Edit" : "Review"}
              </button>
            </li>
          ))}
        </ul>
      </section>

        <BlockerList flow={flow} />
        <p className="text-sm text-muted-foreground">
          A full run launches hundreds of Rosetta design jobs and takes hours.
          Launching opens its run page, where you follow it. It is also on the
          Jobs page and in Your runs. Results are written to the output folder
          when the run finishes.
        </p>
      </div>
    </div>
  );
}
