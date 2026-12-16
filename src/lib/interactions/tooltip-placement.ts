export interface TooltipPlacement {
  left: number;
  top: number;
  /** The widest the tooltip may be, in px: its usual cap, or less where the box has less room. */
  maxWidth: number;
  /** Set only on a flipped axis; absent when the tooltip sits at the pointer's lower right. */
  transform?: string;
}

/** Distance between the pointer and the tooltip's nearest corner. */
export const tooltipGap = 12;

// The tooltip's size is not known before it renders, so the fit test uses the most it can take:
// 20rem wide (at the default font size) and about six `text-xs` lines tall.
const tooltipWidthBudget = 320;
const tooltipHeightBudget = 120;
// Narrower than this, a protein id and a locus tag no longer fit on a line.
const tooltipMinWidth = 120;

/**
 * Where to draw a hover tooltip: at the pointer's lower right, or flipped up or left by a CSS
 * translate when the box would clip it and the far side has more room. Its width is capped to the
 * room on its side, so a narrow box wraps the text.
 */
export function placeTooltip(
  pointer: { x: number; y: number },
  box: { width: number; height: number },
): TooltipPlacement {
  const flipX =
    pointer.x + tooltipGap + tooltipWidthBudget > box.width &&
    pointer.x > box.width / 2;
  const flipY =
    pointer.y + tooltipGap + tooltipHeightBudget > box.height &&
    pointer.y > box.height / 2;
  const room = flipX
    ? pointer.x - tooltipGap
    : box.width - pointer.x - tooltipGap;
  return {
    left: flipX ? pointer.x - tooltipGap : pointer.x + tooltipGap,
    top: flipY ? pointer.y - tooltipGap : pointer.y + tooltipGap,
    maxWidth: Math.min(tooltipWidthBudget, Math.max(room, tooltipMinWidth)),
    ...(flipX || flipY
      ? {
          transform: `translate(${flipX ? "-100%" : "0"}, ${flipY ? "-100%" : "0"})`,
        }
      : {}),
  };
}
