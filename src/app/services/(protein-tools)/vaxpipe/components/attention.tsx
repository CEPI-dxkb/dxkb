import { createContext, useContext, useEffect, useRef } from "react";

import { useMediaQuery } from "@/hooks/use-media-query";
import { reducedMotionQuery } from "@/lib/reduced-motion";
import { cn } from "@/lib/utils";

/** The fields a "what is left" line can point at. */
export type AttentionField =
  | "structure"
  | "sample"
  | "variants"
  | "iterations"
  | "mutations"
  | "nstruct"
  | "relax_seed"
  | "seed_offset"
  | "control_seed"
  | "output_path"
  | "output_file"
  | "licence";

/**
 * The field the user was just sent to from the "things left" list. A new object
 * for every click, so clicking the same line twice highlights it twice.
 */
export interface Attention {
  field: AttentionField;
}

export const AttentionContext = createContext<Attention | null>(null);

/** The control to put the cursor on inside a highlighted field. */
const focusTarget =
  'input:not([type="hidden"]):not([type="range"]):not([type="checkbox"]), [role="checkbox"], [role="switch"], [role="combobox"]';

/**
 * Wraps one field. While it is the field the user was sent to, it is outlined in
 * the accent colour (the outline fades out when `useStageFlow` clears the
 * attention), scrolled into view if it is not, and its control takes focus.
 */
export function Attend({
  field,
  className,
  children,
}: {
  field: AttentionField;
  className?: string;
  children: React.ReactNode;
}) {
  const attention = useContext(AttentionContext);
  const reduceMotion = useMediaQuery(reducedMotionQuery);
  const ref = useRef<HTMLDivElement>(null);
  const active = attention?.field === field;

  useEffect(() => {
    if (!attention || attention.field !== field) return;
    const element = ref.current;
    if (!element) return;
    element.scrollIntoView({
      block: "nearest",
      behavior: reduceMotion ? "auto" : "smooth",
    });
    element.querySelector<HTMLElement>(focusTarget)?.focus({
      preventScroll: true,
    });
  }, [attention, field, reduceMotion]);

  return (
    <div
      ref={ref}
      data-attention={active || undefined}
      className={cn(
        // The outline is a pseudo-element 0.75rem outside the field, behind it
        // (`isolate` keeps it above the card): a single 2px border around a
        // tinted panel with air around the field, and no layout shift when it
        // appears. `scroll-my-4` leaves room for it when the field is scrolled
        // into view.
        "relative isolate scroll-my-4 before:pointer-events-none before:absolute before:-inset-3 before:-z-10 before:rounded-xl before:border-2 before:border-secondary before:bg-secondary/10 before:opacity-0 before:transition-opacity before:duration-500",
        active && "before:opacity-100",
        className,
      )}
    >
      {children}
    </div>
  );
}
