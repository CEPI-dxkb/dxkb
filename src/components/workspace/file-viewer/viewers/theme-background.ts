import type { Color } from "molstar/lib/mol-util/color";

/**
 * The page background (`--background`) as the color Mol* paints its canvas with, because its own cream default
 * leaves dark themes a white box. A probe element and a 2D canvas turn the `lab()`/`oklch()` some browsers compute
 * into sRGB; `undefined` without a canvas (jsdom).
 */
export function readThemeBackground(host: Element): Color | undefined {
  const context = document.createElement("canvas").getContext("2d", {
    willReadFrequently: true,
  });
  if (!context) return undefined;
  const probe = document.createElement("div");
  probe.style.backgroundColor = "var(--background)";
  host.append(probe);
  const background = getComputedStyle(probe).backgroundColor;
  probe.remove();
  context.fillStyle = background;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return ((red << 16) | (green << 8) | blue) as Color;
}
