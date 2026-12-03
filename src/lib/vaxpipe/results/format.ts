const emDash = "—";

/** The real minus sign (U+2212) the ΔREU figures are shown with. */
export const minusSign = "\u2212";

const countFormat = new Intl.NumberFormat("en-US");

/**
 * A ΔREU value with two decimals and a real minus sign (U+2212, which lines up
 * with the plus-less positives in a column); an em dash when there is none. A
 * negative that rounds to zero is shown as "0.00", never "−0.00".
 */
export function formatDeltaReu(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return emDash;
  const magnitude = Math.abs(value).toFixed(2);
  return value < 0 && magnitude !== "0.00"
    ? `${minusSign}${magnitude}`
    : magnitude;
}

/** A whole count with thousands separators, the same on the server and in the browser. */
export function formatCount(value: number): string {
  return Number.isFinite(value) ? countFormat.format(value) : emDash;
}
