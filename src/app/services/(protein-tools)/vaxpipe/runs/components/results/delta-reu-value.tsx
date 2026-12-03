import { formatDeltaReu } from "@/lib/vaxpipe/results/format";

const minusSign = "−";

/**
 * A ΔREU value as the tables show it. A negative one (the design scored lower
 * than the relaxed wild type, so it is more stable) is green, but the minus
 * sign carries the meaning: a value that rounds to "0.00" shows no sign and no
 * color.
 */
export function DeltaReuValue({ value }: { value: number | null }) {
  const text = formatDeltaReu(value);
  return (
    <span
      className={
        text.startsWith(minusSign) ? "text-success tabular-nums" : "tabular-nums"
      }
    >
      {text}
    </span>
  );
}
