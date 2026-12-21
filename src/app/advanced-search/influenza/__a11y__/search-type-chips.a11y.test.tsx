import "@/app/globals.css";

import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, type RenderResult } from "vitest-browser-react";

import type { FluPreset } from "@/lib/influenza-search/options";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";
import { formatBlockingViolations, renderWithTheme, runAxeOnContainer } from "@/test-helpers/render-with-theme";

import { FluDataTypeChips, FluPresetChips, FluVirusTypeChips } from "../influenza-search-chips";

/** Every theme block in globals.css. */
const themes = ["dxkb-light", "dxkb-dark"] as const;

/** The Search Type card's chip rows on the services surface, as the advanced-search layout draws them. */
function Chips() {
  const [state, setState] = useState<FluSearchState>(defaultFluSearchState);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  function change(patch: Partial<FluSearchState>) {
    setState((current) => ({ ...current, ...patch }));
  }
  function pick(preset: FluPreset) {
    setActivePreset((current) => (current === preset.id ? null : preset.id));
  }
  return (
    <div className="service-surface p-4">
      <div className="w-80 space-y-4 rounded-lg bg-card p-4 text-card-foreground">
        <FluPresetChips activePreset={activePreset} onPick={pick} />
        <FluDataTypeChips state={state} onChange={change} />
        <FluVirusTypeChips state={state} onChange={change} />
      </div>
    </div>
  );
}

interface State {
  label: string;
  prepare?: (screen: RenderResult) => Promise<void>;
}

const states: State[] = [
  { label: "at rest (Genome / Strain and influenza A checked, no preset)" },
  {
    label: "with a lit preset, Protein and two virus types",
    prepare: async (screen) => {
      await screen.getByRole("button", { name: "H5N1 Outbreak 2024" }).click();
      await screen.getByRole("radio", { name: "Protein" }).click();
      await screen.getByRole("checkbox", { name: "Influenza B" }).click();
      await expect.element(screen.getByRole("checkbox", { name: "Influenza B" })).toHaveAttribute("aria-checked", "true");
      // Move the pointer off the chips, so the lit states are scanned, not their hover.
      await screen.getByText("Data Type").hover();
    },
  },
];

describe("Influenza Search chip rows — a11y", () => {
  afterEach(() => cleanup());

  for (const state of states) {
    for (const theme of themes) {
      it(`${state.label} / ${theme} has no blocking violations`, async () => {
        const screen = await renderWithTheme(<Chips />);
        document.documentElement.setAttribute("data-theme", theme);
        await state.prepare?.(screen);
        await Promise.allSettled(document.getAnimations().map((animation) => animation.finished));
        const { blocking, warnings } = await runAxeOnContainer(document.body);
        if (warnings.length > 0) console.warn(`[a11y] ${state.label}/${theme}: ${String(warnings.length)} warn-tier`);
        expect(
          blocking,
          blocking.length === 0 ? undefined : formatBlockingViolations(blocking, `${state.label}/${theme}`),
        ).toEqual([]);
      });
    }
  }
});
