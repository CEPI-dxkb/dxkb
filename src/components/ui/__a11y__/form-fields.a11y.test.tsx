import { expect, describe, it } from "vitest";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  allThemes,
  applyTheme,
  renderWithTheme,
  runAxeOnContainer,
  formatBlockingViolations,
} from "@/test-helpers/render-with-theme";

describe("Checkbox — a11y primitive", () => {
  const states: { label: string; ui: React.ReactNode }[] = [
    {
      label: "unchecked with label",
      ui: (
        <div className="flex items-center gap-2">
          <Checkbox id="chk-default" />
          <Label htmlFor="chk-default">Accept terms</Label>
        </div>
      ),
    },
    {
      label: "checked with label",
      ui: (
        <div className="flex items-center gap-2">
          <Checkbox id="chk-checked" defaultChecked />
          <Label htmlFor="chk-checked">Subscribe to newsletter</Label>
        </div>
      ),
    },
    {
      label: "disabled with label",
      ui: (
        <div className="flex items-center gap-2">
          <Checkbox id="chk-disabled" disabled />
          <Label htmlFor="chk-disabled">Unavailable option</Label>
        </div>
      ),
    },
  ];

  for (const state of states) {
    for (const theme of allThemes) {
      it(`${state.label} / ${theme} has no blocking violations`, async () => {
        const screen = await renderWithTheme(state.ui, theme);
        applyTheme(theme);
        const { blocking, warnings } = await runAxeOnContainer(screen.container);
        if (warnings.length > 0) {
          console.warn(`[a11y] Checkbox/${state.label}/${theme}: ${String(warnings.length)} warn-tier`);
        }
        expect(
          blocking,
          blocking.length === 0 ? undefined : formatBlockingViolations(blocking, `Checkbox/${state.label}/${theme}`),
        ).toEqual([]);
      });
    }
  }
});
