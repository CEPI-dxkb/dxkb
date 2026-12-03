import {
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Check, ChevronDown, ChevronRight, Minus, Plus } from "lucide-react";

import { Switch } from "@/components/ui/switch";
import { useMediaQuery, useMediaQueryState } from "@/hooks/use-media-query";
import {
  iterationsRange,
  mutationsRange,
  nstructRange,
  variantOptions,
  type Variant,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import {
  formatCount,
  modelCountNote,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-utils";
import { cn } from "@/lib/utils";

import type { StageFlow } from "./use-stage-flow";
import { clamp, OligomerRing, StepBadge } from "./vaxpipe-fields";
import {
  fileName,
  methodMeta,
  num,
  setField,
  toggleVariant,
  type Run,
} from "./vaxpipe-run";
import type { Stage } from "./vaxpipe-stages";

/** The − / number / + pill, used on the wires at `xl` and inside the cards below it. */
function StepperControl({
  label,
  value,
  min,
  max,
  onChange,
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (Number.isNaN(value) ? "" : String(value));
  const invalid = Number.isNaN(value) || value < min || value > max;

  function bump(delta: number) {
    setDraft(null);
    onChange(clamp((Number.isNaN(value) ? min : value) + delta, min, max));
  }

  return (
    <div
      title="Shift-click or Shift+↑/↓ for steps of 10"
      className={cn(
        "flex items-center rounded-full border-2 bg-card shadow-md",
        invalid ? "border-destructive" : "border-secondary",
        className,
      )}
    >
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={(event: MouseEvent) => {
          bump(event.shiftKey ? -10 : -1);
        }}
        className="flex size-7 items-center justify-center rounded-full hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Minus className="size-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={shown}
        onChange={(event) => {
          setDraft(event.target.value);
          const text = event.target.value.trim();
          onChange(/^\d+$/.test(text) ? Number(text) : Number.NaN);
        }}
        onFocus={(event) => {
          event.target.select();
        }}
        onBlur={() => {
          setDraft(null);
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key === "ArrowUp") {
            event.preventDefault();
            bump(event.shiftKey ? 10 : 1);
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            bump(event.shiftKey ? -10 : -1);
          }
        }}
        className="w-11 rounded-sm bg-transparent text-center text-base font-bold tabular-nums focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      />
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={(event: MouseEvent) => {
          bump(event.shiftKey ? 10 : 1);
        }}
        className="flex size-7 items-center justify-center rounded-full hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

function WirePill({
  x,
  caption,
  ...control
}: {
  x: number;
  caption: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div
      style={{ "--x": `${String(x)}%` } as CSSProperties}
      className="pointer-events-auto absolute top-1/2 left-(--x) flex -translate-1/2 flex-col items-center gap-1"
    >
      <StepperControl {...control} />
      <span className="rounded bg-card px-1.5 text-xs font-medium text-muted-foreground shadow-xs">
        {caption}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------- canvas

function Node({
  n,
  title,
  done,
  active,
  onSelect,
  children,
  footer,
  className,
  bodyClassName,
}: {
  n: number;
  title: string;
  done: boolean;
  active: boolean;
  onSelect: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Extra classes for the card (the narrow layout stretches it to its row). */
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex w-full flex-col rounded-xl border bg-card p-4 shadow-sm transition-all hover:shadow-md",
        active && "border-primary ring-2 ring-primary/30",
        className,
      )}
    >
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className="flex w-full items-center gap-2 text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
      >
        <StepBadge n={n} done={done} className="size-7 text-xs" />
        <span className="font-semibold">{title}</span>
      </button>
      <div className={cn("mt-3 flex-1", bodyClassName)}>{children}</div>
      {footer && <div className="relative z-10 mt-3">{footer}</div>}
    </div>
  );
}

// What each node shows. Shared by the wide canvas and the narrow one.

function StructureBody({
  structure,
  ringClassName,
}: {
  structure: Run["structure"];
  ringClassName: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <OligomerRing
        chains={structure.facts?.chains ?? null}
        className={ringClassName}
      />
      <div className="min-w-0">
        <p className="truncate font-medium">
          {structure.path ? fileName(structure.path) : "No structure"}
        </p>
        <p className="text-sm text-muted-foreground">
          {structure.facts
            ? `${String(structure.facts.chains)} chains · ${String(structure.facts.residues)} aa`
            : structure.status === "checking"
              ? "checking…"
              : "pick a PDB"}
        </p>
      </div>
    </div>
  );
}

function ConsensusBody({ run }: { run: Run }) {
  const { values, branches } = run;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Evidence from {branches} method{branches === 1 ? "" : "s"}
      </p>
      <div className="mt-2 flex items-center gap-1">
        {variantOptions.map((option) => (
          <span
            key={option.value}
            className={cn(
              "h-3 flex-1 rounded-full",
              values.variants.includes(option.value)
                ? methodMeta[option.value].dot
                : "bg-muted",
            )}
          />
        ))}
      </div>
      <p className="mt-2 text-sm font-medium">
        {branches === 0
          ? "Turn on a method"
          : branches === 1
            ? "No agreement to rank"
            : `${String(branches)}/${String(branches)} = strongest`}
      </p>
    </>
  );
}

function EnergyBody({ run }: { run: Run }) {
  const { values, counts, branches } = run;
  const countNote = modelCountNote(values.control_mode);
  return (
    <>
      <p className="text-3xl font-bold tabular-nums">
        {counts ? formatCount(counts.designModels) : "—"}
      </p>
      <p className="text-sm text-muted-foreground">design + control models</p>
      <p
        title="mutations × methods × 2 (design + control) × structures"
        className="mt-0.5 text-xs text-muted-foreground tabular-nums"
      >
        {num(values.mutations)} × {branches} × 2 × {num(values.nstruct)}
      </p>
      {countNote && (
        <p className="mt-0.5 text-xs text-muted-foreground">{countNote}</p>
      )}
    </>
  );
}

function OutputBody({ run }: { run: Run }) {
  const { values } = run;
  return (
    <>
      <p className="truncate font-medium">{values.output_file || "unnamed"}</p>
      <p className="truncate text-sm text-muted-foreground">
        {values.output_path || "no folder"}
      </p>
      <p className="mt-1 flex items-center gap-1 text-sm">
        {values.rosetta_license_ack ? (
          <Check className="size-4 text-success" />
        ) : (
          <span className="size-4 rounded-full border border-dashed" />
        )}
        Rosetta licence
      </p>
    </>
  );
}

interface StepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

/** What both layouts need from the flow. */
interface CanvasProps {
  flow: StageFlow;
  pick: (stage: Stage) => void;
  iterations: StepperProps;
  mutations: StepperProps;
  nstruct: StepperProps;
}

// --------------------------------------------------------------- the backdrop

/** Row positions (percent of the canvas height) of the three method lanes. */
const laneRows = [16.67, 50, 83.33] as const;

/** The dotted grid behind the whole canvas. */
function DotBackdrop() {
  return (
    <svg aria-hidden className="absolute inset-0 size-full" focusable="false">
      <defs>
        <pattern
          id="vp-dots"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx="1.5"
            cy="1.5"
            r="1.5"
            className="fill-muted-foreground/25"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#vp-dots)" />
    </svg>
  );
}

/**
 * The wires of the wide canvas, in percentage space so they line up with its
 * five-column grid whatever its width. Nodes sit on top and are opaque, so
 * wires are drawn centre to centre. Rendered inside the grid's own box, so the
 * canvas padding around it does not move them.
 */
function CanvasWires({
  variants,
  reduceMotion,
}: {
  variants: readonly Variant[];
  reduceMotion: boolean;
}) {
  const dash = (on: boolean) => (on ? "7 7" : "2 7");
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full"
    >
      {variantOptions.map((option, index) => {
        const y = laneRows[index] ?? 50;
        const on = variants.includes(option.value);
        const common = {
          fill: "none",
          strokeWidth: 3,
          strokeLinecap: "round" as const,
          vectorEffect: "non-scaling-stroke" as const,
          strokeDasharray: dash(on),
          className: on
            ? methodMeta[option.value].stroke
            : "stroke-muted-foreground/30",
        };
        const animated = on && !reduceMotion;
        return (
          <g key={option.value}>
            <path
              d={`M10 50 C20 50, 20 ${String(y)}, 30 ${String(y)}`}
              {...common}
            >
              {animated && (
                <animate
                  attributeName="stroke-dashoffset"
                  from="14"
                  to="0"
                  dur="1.2s"
                  repeatCount="indefinite"
                />
              )}
            </path>
            <path
              d={`M30 ${String(y)} C40 ${String(y)}, 40 50, 50 50`}
              {...common}
            >
              {animated && (
                <animate
                  attributeName="stroke-dashoffset"
                  from="14"
                  to="0"
                  dur="1.2s"
                  repeatCount="indefinite"
                />
              )}
            </path>
          </g>
        );
      })}
      {["M50 50 L70 50", "M70 50 L90 50"].map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          strokeDasharray="7 7"
          className="stroke-primary/50"
        >
          {!reduceMotion && variants.length > 0 && (
            <animate
              attributeName="stroke-dashoffset"
              from="14"
              to="0"
              dur="1.2s"
              repeatCount="indefinite"
            />
          )}
        </path>
      ))}
    </svg>
  );
}

// ------------------------------------------------------------------- canvas

/** From this width the canvas is the wide one; it is Tailwind's `xl`. */
const wideQuery = "(min-width: 80rem)";

/**
 * The pipeline. From `xl` it is five columns with the multipliers on the wires;
 * below that it is a grid of self-contained cards (`NarrowCanvas`) with each
 * multiplier inside the card it feeds. Once the window is known only one of
 * the two is rendered, so every control exists once.
 */
export function PipelineCanvas({
  flow,
  onPick,
}: {
  flow: StageFlow;
  /** Called with the stage the user clicked, so the page can scroll to the editor. */
  onPick?: (stage: Stage) => void;
}) {
  const { page, run } = flow;
  const { values } = run;
  const wide = useMediaQueryState(wideQuery);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const pick = (stage: Stage) => {
    flow.select(stage);
    onPick?.(stage);
  };
  const shared: CanvasProps = {
    flow,
    pick,
    iterations: {
      label: "Iterations per method",
      value: values.iterations,
      min: iterationsRange.min,
      max: iterationsRange.max,
      onChange: (next) => {
        setField(page, "iterations", next);
      },
    },
    mutations: {
      label: "Mutations kept",
      value: values.mutations,
      min: mutationsRange.min,
      max: mutationsRange.max,
      onChange: (next) => {
        setField(page, "mutations", next);
      },
    },
    nstruct: {
      label: "Structures each",
      value: values.nstruct,
      min: nstructRange.min,
      max: nstructRange.max,
      onChange: (next) => {
        setField(page, "nstruct", next);
      },
    },
  };

  const wideCanvas = (
    <WideCanvas
      {...shared}
      variants={values.variants}
      reduceMotion={reduceMotion}
    />
  );
  const narrowCanvas = <NarrowCanvas {...shared} />;

  return (
    <div className="relative bg-muted">
      <DotBackdrop />
      {wide === undefined ? (
        // Server render and hydration: the window is not known, so both layouts
        // are in the HTML and CSS (`xl` is `wideQuery`) shows the right one from
        // the first paint, and hides the other from assistive technology. The
        // browser then keeps only the matching one.
        <>
          <div className="hidden xl:block">{wideCanvas}</div>
          <div className="xl:hidden">{narrowCanvas}</div>
        </>
      ) : wide ? (
        wideCanvas
      ) : (
        narrowCanvas
      )}
    </div>
  );
}

/**
 * `xl` and up: five columns, the multipliers sit on the wires between them. The
 * grid is one box (wires, nodes and multipliers share it) inside a canvas that
 * pads the same 2rem above the sampling-lanes tag as below the last lane.
 */
function WideCanvas({
  flow,
  pick,
  iterations,
  mutations,
  nstruct,
  variants,
  reduceMotion,
}: CanvasProps & {
  variants: readonly Variant[];
  reduceMotion: boolean;
}) {
  const { page, run, active, complete } = flow;
  const { values, counts, branches } = run;

  return (
    <div className="relative pt-8">
      <div className="relative">
        <CanvasWires variants={variants} reduceMotion={reduceMotion} />
        <div className="relative grid h-96 grid-cols-5">
          {/* 1 */}
          <div className="flex items-center px-12">
            <Node
              n={1}
              title="Structure"
              done={complete.input}
              active={active === "input"}
              onSelect={() => {
                pick("input");
              }}
            >
              <StructureBody
                structure={run.structure}
                ringClassName="size-14"
              />
            </Node>
          </div>

          {/* 2 */}
          <div className="relative grid grid-rows-3">
            <button
              type="button"
              aria-pressed={active === "sample"}
              onClick={() => {
                pick("sample");
              }}
              className={cn(
                "absolute top-0 left-12 flex items-center gap-2 justify-self-start rounded-full border bg-card py-0.5 pr-3 pl-0.5 text-sm font-semibold whitespace-nowrap shadow-sm transition-all hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                active === "sample" && "border-primary ring-2 ring-primary/30",
              )}
            >
              <StepBadge
                n={2}
                done={complete.sample}
                className="size-6 text-xs"
              />
              Sampling lanes
              <span className="font-normal text-muted-foreground tabular-nums">
                {num(values.iterations)} × {branches} ={" "}
                {counts ? formatCount(counts.samplingJobs) : "—"} jobs
              </span>
            </button>
            {variantOptions.map((option) => {
              const on = values.variants.includes(option.value);
              return (
                <div key={option.value} className="flex items-center px-12">
                  <div
                    className={cn(
                      "relative flex w-full items-center gap-3 rounded-xl border bg-card p-2.5 shadow-sm transition-all hover:shadow-md",
                      active === "sample" &&
                        on &&
                        "border-primary ring-2 ring-primary/30",
                      !on &&
                        "border-dashed border-muted-foreground/30 bg-card/50",
                    )}
                  >
                    <span
                      className={cn(
                        "w-1.5 shrink-0 self-stretch rounded-full",
                        on
                          ? methodMeta[option.value].dot
                          : "bg-muted-foreground/30",
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        pick("sample");
                      }}
                      className={cn(
                        "min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/50",
                        !on && "opacity-60",
                      )}
                    >
                      <span className="block truncate font-semibold">
                        {option.label}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {on ? `${num(values.iterations)} samples` : "off"}
                      </span>
                    </button>
                    <Switch
                      className="relative z-10"
                      checked={on}
                      onCheckedChange={() => {
                        toggleVariant(page, values.variants, option.value);
                      }}
                      aria-label={`${option.label} on canvas`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 3 */}
          <div className="flex items-center px-12">
            <Node
              n={3}
              title="Consensus"
              done={complete.consensus}
              active={active === "consensus"}
              onSelect={() => {
                pick("consensus");
              }}
            >
              <ConsensusBody run={run} />
            </Node>
          </div>

          {/* 4 */}
          <div className="flex items-center px-12">
            <Node
              n={4}
              title="Rosetta energy"
              done={complete.energy}
              active={active === "energy"}
              onSelect={() => {
                pick("energy");
              }}
            >
              <EnergyBody run={run} />
            </Node>
          </div>

          {/* 5 */}
          <div className="flex items-center px-12">
            <Node
              n={5}
              title="Review & launch"
              done={complete.output}
              active={active === "output"}
              onSelect={() => {
                pick("output");
              }}
            >
              <OutputBody run={run} />
            </Node>
          </div>
        </div>

        {/* Multipliers on the wires */}
        <div className="pointer-events-none absolute inset-0">
          <WirePill x={20} caption="iterations" {...iterations} />
          <WirePill x={60} caption="mutations" {...mutations} />
          <WirePill x={80} caption="structures" {...nstruct} />
        </div>
      </div>
    </div>
  );
}

/** A small chevron that joins a card to the one after it. */
function FlowArrow({
  direction,
  className,
}: {
  direction: "down" | "right";
  className: string;
}) {
  const Icon = direction === "down" ? ChevronDown : ChevronRight;
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute z-10 size-6 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-xs",
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

/** Where a card hands over to the next: down while the cards stack, right while they sit in a row. */
function FlowArrows({
  down = true,
  right = false,
}: {
  down?: boolean;
  right?: boolean;
}) {
  return (
    <>
      {down && (
        <FlowArrow
          direction="down"
          className="top-full left-1/2 flex -translate-x-1/2 -translate-y-1/4 sm:hidden"
        />
      )}
      {right && (
        <FlowArrow
          direction="right"
          className="hidden md:top-1/2 md:left-full md:flex md:-translate-x-1/4 md:-translate-y-1/2"
        />
      )}
    </>
  );
}

/** The multiplier (− n +) with its caption, at the foot of the card it feeds. */
function CardStepper({
  caption,
  aside,
  ...control
}: StepperProps & { caption: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t pt-3">
      <StepperControl {...control} />
      <span className="text-sm text-muted-foreground">{caption}</span>
      {aside}
    </div>
  );
}

/**
 * Below `xl` there is no room for wires, so every step is a card of its own:
 * stacked on a phone, a 2-up grid on a tablet, and on a laptop-width window two
 * rows (structure → lanes, then consensus → energy → output). The three
 * multipliers sit at the foot of the card they feed, and the three methods
 * are pills that wrap instead of three tall rows.
 */
function NarrowCanvas({
  flow,
  pick,
  iterations,
  mutations,
  nstruct,
}: CanvasProps) {
  const { page, run, active, complete } = flow;
  const { values, counts, branches } = run;

  return (
    <div className="relative grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 md:grid-cols-6">
      <div className="relative sm:col-span-2">
        <Node
          n={1}
          title="Structure"
          done={complete.input}
          active={active === "input"}
          onSelect={() => {
            pick("input");
          }}
          className="h-full"
          bodyClassName="flex items-center"
        >
          <StructureBody structure={run.structure} ringClassName="size-12" />
        </Node>
        <FlowArrows right />
      </div>

      <div className="relative sm:col-span-2 md:col-span-4">
        <Node
          n={2}
          title="Sampling lanes"
          done={complete.sample}
          active={active === "sample"}
          onSelect={() => {
            pick("sample");
          }}
          className="h-full"
          footer={
            <CardStepper
              caption="iterations per method"
              aside={
                <span className="text-sm text-muted-foreground tabular-nums sm:ml-auto">
                  {num(values.iterations)} × {branches} ={" "}
                  <b className="font-semibold text-foreground">
                    {counts ? formatCount(counts.samplingJobs) : "—"}
                  </b>{" "}
                  jobs
                </span>
              }
              {...iterations}
            />
          }
        >
          <div className="flex flex-wrap gap-2">
            {variantOptions.map((option) => {
              const on = values.variants.includes(option.value);
              return (
                <div
                  key={option.value}
                  className={cn(
                    "relative flex items-center gap-2 rounded-full border bg-card py-1 pr-1.5 pl-3 shadow-xs transition-shadow hover:shadow-sm",
                    on
                      ? "border-border"
                      : "border-dashed border-muted-foreground/30 bg-card/50",
                  )}
                >
                  <span
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      on
                        ? methodMeta[option.value].dot
                        : "bg-muted-foreground/30",
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      pick("sample");
                    }}
                    className={cn(
                      "text-sm font-semibold after:absolute after:inset-0 after:rounded-full focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/50",
                      !on && "text-muted-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                  <Switch
                    className="relative z-10"
                    checked={on}
                    onCheckedChange={() => {
                      toggleVariant(page, values.variants, option.value);
                    }}
                    aria-label={`${option.label} on canvas`}
                  />
                </div>
              );
            })}
          </div>
        </Node>
        <FlowArrows />
      </div>

      <div className="relative md:col-span-2">
        <Node
          n={3}
          title="Consensus"
          done={complete.consensus}
          active={active === "consensus"}
          onSelect={() => {
            pick("consensus");
          }}
          className="h-full"
          footer={<CardStepper caption="mutations kept" {...mutations} />}
        >
          <ConsensusBody run={run} />
        </Node>
        <FlowArrows right />
      </div>

      <div className="relative md:col-span-2">
        <Node
          n={4}
          title="Rosetta energy"
          done={complete.energy}
          active={active === "energy"}
          onSelect={() => {
            pick("energy");
          }}
          className="h-full"
          footer={<CardStepper caption="structures each" {...nstruct} />}
        >
          <EnergyBody run={run} />
        </Node>
        <FlowArrows right />
      </div>

      <div className="relative sm:col-span-2">
        <Node
          n={5}
          title="Review & launch"
          done={complete.output}
          active={active === "output"}
          onSelect={() => {
            pick("output");
          }}
          className="h-full"
        >
          <OutputBody run={run} />
        </Node>
      </div>
    </div>
  );
}
