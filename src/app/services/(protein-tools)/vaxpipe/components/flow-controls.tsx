import { serviceCatalog } from "@/lib/services/catalog";
import { cn } from "@/lib/utils";

import type { VaxpipePageState } from "../use-vaxpipe-page";
import type { StageFlow } from "./use-stage-flow";
import { StepBadge, SubmitButton } from "./vaxpipe-fields";
import { presets, setFields, type Run } from "./vaxpipe-run";
import { stageOrder } from "./vaxpipe-stages";

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
      {children}
    </kbd>
  );
}

/** "Step through with ← →", shown in the canvas header. */
export function StepKeysHint({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        "items-center gap-1.5 text-sm text-muted-foreground",
        className,
      )}
    >
      Step through with <Kbd>←</Kbd> <Kbd>→</Kbd>
    </p>
  );
}

/** Scout / Reference / Deep: sets iterations, mutations and structures in one click. */
export function PresetPicker({
  page,
  run,
}: {
  page: VaxpipePageState;
  run: Run;
}) {
  const preset = run.preset;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm text-muted-foreground">Presets</span>
      <div
        role="group"
        aria-label="Presets"
        title="Sets iterations, mutations and structures in one click"
        className="flex items-center gap-1 rounded-full bg-muted p-1"
      >
        {presets.map((entry) => {
          const on = preset?.id === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={on}
              title={`${entry.blurb} ${String(entry.iterations)} / ${String(entry.mutations)} / ${String(entry.nstruct)}`}
              onClick={() => {
                setFields(page, {
                  iterations: entry.iterations,
                  mutations: entry.mutations,
                  nstruct: entry.nstruct,
                });
              }}
              className={cn(
                "rounded-full px-3 py-1 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                on
                  ? "bg-secondary text-secondary-foreground shadow-xs"
                  : "hover:bg-card",
              )}
            >
              {entry.name}
            </button>
          );
        })}
        {/* Not a button: it names the state once a number is edited by hand. */}
        {!preset && (
          <span
            aria-current="true"
            title="The numbers don't match a preset"
            className="cursor-default rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground shadow-xs"
          >
            Custom
          </span>
        )}
      </div>
    </div>
  );
}

const pillButton =
  "rounded-full px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * The footer's forward action: Next on the first four steps (held back until the
 * step's settings are valid, which is what lets moving on complete it), Submit
 * on the last.
 */
export function FooterAction({
  flow,
  onSubmit,
}: {
  flow: StageFlow;
  onSubmit: () => void;
}) {
  const { following, select, valid, active, launchReady, page } = flow;
  if (!following) {
    return (
      <SubmitButton
        ready={launchReady}
        submitting={page.isSubmitting}
        onClick={onSubmit}
      />
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {!valid[active] && (
        <p className="text-sm text-muted-foreground">
          Finish this step to continue.
        </p>
      )}
      <button
        type="button"
        disabled={!valid[active]}
        onClick={() => {
          select(following);
        }}
        className={cn(
          pillButton,
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover disabled:opacity-40 disabled:hover:bg-secondary",
        )}
      >
        Next →
      </button>
    </div>
  );
}

export function BackButton({ flow }: { flow: StageFlow }) {
  const { previous, select } = flow;
  return (
    <button
      type="button"
      disabled={!previous}
      onClick={() => {
        if (previous) select(previous);
      }}
      className={cn(
        pillButton,
        "border bg-card hover:bg-muted disabled:opacity-40 disabled:hover:bg-card",
      )}
    >
      ← Back
    </button>
  );
}

/** What is still in the way of Submit; each line jumps to its step. */
export function BlockerList({ flow }: { flow: StageFlow }) {
  const { blockers, goToBlocker } = flow;
  if (blockers.length === 0) return null;
  return (
    <div className="rounded-xl border border-dashed bg-muted/40 p-4">
      <p className="text-sm font-semibold">
        {blockers.length === 1
          ? "One thing left"
          : `${String(blockers.length)} things left`}{" "}
        before you can submit
      </p>
      <ul className="mt-2 space-y-1">
        {blockers.map((blocker) => (
          <li key={blocker.stage}>
            <button
              type="button"
              onClick={() => {
                goToBlocker(blocker);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <StepBadge
                n={stageOrder.indexOf(blocker.stage) + 1}
                className="size-5 text-2xs"
              />
              <span className="flex-1">{blocker.label}</span>
              <span className="text-muted-foreground">Go →</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The navy hero band: title, one line, and the progress readout on the right. */
export function PipelineHero({ flow }: { flow: StageFlow }) {
  const { completeCount, complete, active } = flow;
  return (
    <div className="bg-linear-to-b from-primary via-primary to-primary/80 px-4 pt-5 pb-12 text-primary-foreground md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h1 className="text-3xl font-bold">{serviceCatalog.vaxpipe.title}</h1>
          <p className="mt-1 max-w-2xl text-primary-foreground/85">
            {serviceCatalog.vaxpipe.description}
          </p>
        </div>
        <div className="min-w-48">
          <p className="text-sm font-semibold">
            {completeCount === stageOrder.length
              ? "All steps complete"
              : `${String(completeCount)} of ${String(stageOrder.length)} steps complete`}
          </p>
          <div className="mt-1.5 flex gap-1" aria-hidden>
            {stageOrder.map((id) => (
              <span
                key={id}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  complete[id]
                    ? "bg-primary-foreground"
                    : active === id
                      ? "bg-secondary"
                      : "bg-primary-foreground/25",
                )}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
