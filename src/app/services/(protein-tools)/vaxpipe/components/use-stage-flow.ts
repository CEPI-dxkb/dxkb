import { useEffect, useRef, useState } from "react";

import { useMediaQuery } from "@/hooks/use-media-query";
import {
  iterationsRange,
  mutationsRange,
  nstructRange,
} from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

import type { VaxpipePageState } from "../use-vaxpipe-page";
import type { Attention, AttentionField } from "./attention";
import { useRun, type Run } from "./vaxpipe-run";
import { stageOrder, stageShort, type Stage } from "./vaxpipe-stages";

// Completion rule: a step is complete only once its settings are valid *and*
// the user has moved on from it; Launch needs all five. Nothing arrives
// pre-completed, so a rerun still has to be looked at step by step.

/** How long the field a "things left" line points at stays outlined. */
const attentionMs = 2800;

function inRange(value: number, range: { min: number; max: number }) {
  return !Number.isNaN(value) && value >= range.min && value <= range.max;
}

/** A seed is a whole number from 0 up; an emptied box is NaN. */
function seedOk(value: number) {
  return Number.isInteger(value) && value >= 0;
}

function seedLabel(label: string) {
  return `${label} must be a whole number, 0 or greater`;
}

export interface Blocker {
  stage: Stage;
  label: string;
  /** The step that fixes it (a missing method is fixed on Sampling lanes, whichever step reports it). */
  goTo: Stage;
  /** The field to outline there; none when the step only needs looking at. */
  field?: AttentionField;
}

/** Step state: the active stage, which stages are complete, and what blocks Launch. */
export function useStageFlow(page: VaxpipePageState, resetCount: number) {
  const run = useRun(page);
  const { values, readiness, branches } = run;
  const [active, setActive] = useState<Stage>("input");
  // Stages the user has moved on from (see the completion rule above).
  const [left, setLeft] = useState<ReadonlySet<Stage>>(new Set());
  const [seenReset, setSeenReset] = useState(resetCount);
  // The field a clicked "things left" line points at, outlined for a moment.
  const [attention, setAttention] = useState<Attention | null>(null);

  if (seenReset !== resetCount) {
    setSeenReset(resetCount);
    setLeft(new Set());
    setActive("input");
    setAttention(null);
  }

  useEffect(() => {
    if (!attention) return;
    const timer = setTimeout(() => {
      setAttention(null);
    }, attentionMs);
    return () => {
      clearTimeout(timer);
    };
  }, [attention]);

  const valid: Record<Stage, boolean> = {
    input: readiness.items[0],
    sample:
      branches > 0 &&
      inRange(values.iterations, iterationsRange) &&
      seedOk(values.seed_offset),
    consensus: branches > 0 && inRange(values.mutations, mutationsRange),
    energy:
      branches > 0 &&
      inRange(values.nstruct, nstructRange) &&
      seedOk(values.relax_seed) &&
      seedOk(values.control_seed),
    output: readiness.items[3] && readiness.items[4],
  };
  const complete: Record<Stage, boolean> = {
    input: valid.input && left.has("input"),
    sample: valid.sample && left.has("sample"),
    consensus: valid.consensus && left.has("consensus"),
    energy: valid.energy && left.has("energy"),
    output: valid.output,
  };
  const launchReady =
    readiness.ready && stageOrder.every((id) => complete[id]);
  const completeCount = stageOrder.filter((id) => complete[id]).length;

  function select(next: Stage) {
    if (next !== active) setLeft((current) => new Set(current).add(active));
    setActive(next);
  }

  /** Takes the user to what a "things left" line is about and outlines the field. */
  function goToBlocker(blocker: Blocker) {
    select(blocker.goTo);
    if (blocker.field) setAttention({ field: blocker.field });
  }

  const activeIndex = stageOrder.indexOf(active);
  const previous = activeIndex > 0 ? stageOrder[activeIndex - 1] : undefined;
  const following =
    activeIndex < stageOrder.length - 1
      ? stageOrder[activeIndex + 1]
      : undefined;

  const blockers: Blocker[] = [];
  for (const id of stageOrder) {
    if (complete[id]) continue;
    blockers.push({
      stage: id,
      label: blockerLabel(id, valid[id], run),
      ...blockerTarget(id, valid[id], run),
    });
  }
  // Only a verdict (taken, or the check failed) is a blocker. While the check
  // is under way the field's own "Checking name availability..." line says so,
  // and while a run is being submitted `readiness.ready` is false only because
  // the form is busy: listing either made this box pop up and vanish again.
  if (
    blockers.length === 0 &&
    !page.isOutputNameValid &&
    !page.isCheckingOutputName
  ) {
    blockers.push({
      stage: "output",
      label: "The output name is not available yet",
      goTo: "output",
      field: "output_file",
    });
  }

  return {
    run,
    page,
    resetCount,
    active,
    select,
    goToBlocker,
    attention,
    previous,
    following,
    valid,
    complete,
    completeCount,
    launchReady,
    blockers,
  };
}

export type StageFlow = ReturnType<typeof useStageFlow>;

function blockerLabel(stage: Stage, valid: boolean, run: Run): string {
  const { values, structure, readiness, branches } = run;
  if (valid) return `Review ${stageShort[stage]}`;
  switch (stage) {
    case "input":
      if (structure.status === "rejected") return "The structure was rejected";
      if (structure.status === "checking") return "Wait for the structure check";
      // A ready structure with a failing step means the sample name is what failed.
      return structure.status === "ready"
        ? "Fix the sample name"
        : "Choose a structure";
    case "sample":
      if (branches === 0) return "Turn on a design method";
      return inRange(values.iterations, iterationsRange)
        ? seedLabel("Seed offset")
        : `Iterations must be ${String(iterationsRange.min)}–${String(iterationsRange.max)}`;
    case "consensus":
      return branches === 0
        ? "Turn on a design method"
        : `Mutations must be ${String(mutationsRange.min)}–${String(mutationsRange.max)}`;
    case "energy":
      if (branches === 0) return "Turn on a design method";
      if (!inRange(values.nstruct, nstructRange)) {
        return `Structures must be ${String(nstructRange.min)}–${String(nstructRange.max)}`;
      }
      return seedOk(values.relax_seed)
        ? seedLabel("Control seed")
        : seedLabel("Relax seed");
    case "output":
      return !readiness.items[3]
        ? values.output_path
          ? "Name the output file"
          : "Choose an output folder"
        : "Accept the Rosetta licence";
  }
}

/** Where a "things left" line leads: the step and, when something is missing, the field. */
function blockerTarget(
  stage: Stage,
  valid: boolean,
  run: Run,
): Pick<Blocker, "goTo" | "field"> {
  if (valid) return { goTo: stage };
  const { values, structure, readiness, branches } = run;
  switch (stage) {
    case "input":
      return {
        goTo: stage,
        field: structure.status === "ready" ? "sample" : "structure",
      };
    case "sample":
      if (branches === 0) return { goTo: stage, field: "variants" };
      return {
        goTo: stage,
        field: inRange(values.iterations, iterationsRange)
          ? "seed_offset"
          : "iterations",
      };
    case "consensus":
      return branches === 0
        ? { goTo: "sample", field: "variants" }
        : { goTo: stage, field: "mutations" };
    case "energy":
      if (branches === 0) return { goTo: "sample", field: "variants" };
      if (!inRange(values.nstruct, nstructRange)) {
        return { goTo: stage, field: "nstruct" };
      }
      return {
        goTo: stage,
        field: seedOk(values.relax_seed) ? "control_seed" : "relax_seed",
      };
    case "output":
      if (readiness.items[3]) return { goTo: stage, field: "licence" };
      return {
        goTo: stage,
        field: values.output_path ? "output_file" : "output_path",
      };
  }
}

const typingTargets =
  "input, textarea, select, [contenteditable], [role=slider], [role=radio], [role=tab], [role=listbox], [role=combobox], [role=menu], [role=dialog]";

/** ← and → step back and forward through the stages, unless the user is typing. */
export function useStageKeys(flow: StageFlow) {
  const { previous, following, select } = flow;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest(typingTargets)
      ) {
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const next = event.key === "ArrowLeft" ? previous : following;
      if (next) select(next);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [previous, following, select]);
}

/** Brings the inspector into view when a node far above it is picked. */
export function useInspectorScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  function reveal() {
    const element = ref.current;
    if (!element) return;
    requestAnimationFrame(() => {
      const top = element.getBoundingClientRect().top;
      if (top > window.innerHeight - 200 || top < 0) {
        element.scrollIntoView({
          block: "start",
          behavior: reduceMotion ? "auto" : "smooth",
        });
      }
    });
  }
  return { ref, reveal };
}
