import type { Color } from "molstar/lib/mol-util/color";

/**
 * The page background (`--background`) as the color Mol* paints its canvas with,
 * so the viewer follows the theme: its own default is a light cream in every
 * theme, which left the dark themes with a white box and unreadable controls.
 * Read through a probe element and a 2D canvas because the computed value comes
 * back as `lab()`/`oklch()` in some browsers, which only a canvas turns into
 * sRGB. `undefined` where there is no 2D canvas (jsdom).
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
