import { useEffect } from "react";
import Link from "next/link";
import { History } from "lucide-react";

import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { buttonVariants } from "@/components/ui/button-variants";

import type { VaxpipePageState } from "../use-vaxpipe-page";
import {
  BackButton,
  FooterAction,
  PipelineHero,
  PresetPicker,
  StepKeysHint,
} from "./flow-controls";
import { AttentionContext } from "./attention";
import { PipelineCanvas } from "./pipeline-canvas";
import { ReviewStep } from "./review-step";
import { InspectorHeader, StageEditor } from "./stage-editors";
import {
  useInspectorScroll,
  useStageFlow,
  useStageKeys,
} from "./use-stage-flow";
import { stageOrder } from "./vaxpipe-stages";

/**
 * Breaks out of the services layout's `max-w-6xl` + padding so the pipeline can
 * use the whole viewport width (`full-bleed`, which uses no transform: see its
 * comment in `globals.css`). `-my-6` cancels the vertical padding of
 * `.service-container` (`py-6`; `main` has none since the spacing scale), so the
 * hero starts flush under the navbar. A bigger pull would draw the hero over the
 * navbar's lower half. The body clips the sub-pixel overflow `w-screen` can add
 * beside a scrollbar.
 */
function FullBleed({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.body.classList.add("overflow-x-clip");
    return () => {
      document.body.classList.remove("overflow-x-clip");
    };
  }, []);
  return (
    <div className="full-bleed -my-6">
      {children}
    </div>
  );
}

/**
 * The Vaxpipe page: a pipeline canvas of five steps (structure, sampling lanes,
 * consensus, Rosetta energy, review & launch) with the editor for the selected
 * step underneath. See `use-stage-flow.ts` for the completion rule.
 */
export function VaxpipePipeline({ page }: { page: VaxpipePageState }) {
  const flow = useStageFlow(page, page.resetCount);
  const { ref, reveal } = useInspectorScroll();
  useStageKeys(flow);
  const { active, complete } = flow;

  return (
    <FullBleed>
      <PipelineHero flow={flow} />

      <div className="-mt-8 space-y-4 px-4 pb-10 md:px-8">
        <div className="overflow-hidden rounded-2xl border bg-card shadow-lg">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-6 py-2">
            <h2 className="text-lg font-semibold">Pipeline</h2>
            <div className="ml-auto flex flex-wrap items-center gap-x-6 gap-y-2">
              <StepKeysHint className="hidden md:flex" />
              <PresetPicker page={page} run={flow.run} />
              {/* A real link (not `Button render={<Link />}`, which gives the anchor role="button"). */}
              <Link
                href="/services/vaxpipe/runs"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <History data-icon="inline-start" aria-hidden="true" />
                Your runs
              </Link>
            </div>
          </div>
          <PipelineCanvas flow={flow} onPick={reveal} />
        </div>

        <div ref={ref} className="scroll-mt-24">
          <div
            key={active}
            className="overflow-hidden rounded-2xl border bg-card shadow-md duration-200 animate-in fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none"
          >
            <InspectorHeader flow={flow} />
            <AttentionContext value={flow.attention}>
              <div className="p-4">
                {active === "output" ? (
                  <ReviewStep flow={flow} />
                ) : (
                  <StageEditor flow={flow} stage={active} />
                )}
              </div>
            </AttentionContext>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/40 px-6 py-2.5">
              <div className="flex flex-wrap items-center gap-4">
                <BackButton flow={flow} />
                <p className="text-sm text-muted-foreground">
                  Step {stageOrder.indexOf(active) + 1} of {stageOrder.length} ·{" "}
                  {complete[active] ? "complete" : "not complete yet"}
                </p>
              </div>
              <FooterAction
                flow={flow}
                onSubmit={() => {
                  void page.form.handleSubmit();
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <JobParamsDialog {...page.jobParamsDialogProps} />
    </FullBleed>
  );
}
