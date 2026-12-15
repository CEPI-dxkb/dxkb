import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { fluPresets, type FluPreset } from "@/lib/influenza-search/options";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";

import { FluDataTypeChips, FluPresetChips, FluVirusTypeChips } from "../influenza-search-chips";

/** The three rows over real state, so a press shows up as the next render's checked chip. */
function Harness({ onState }: { onState?: (state: FluSearchState) => void }) {
  const [state, setState] = useState<FluSearchState>(defaultFluSearchState);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  function change(patch: Partial<FluSearchState>) {
    const next = { ...state, ...patch };
    setState(next);
    onState?.(next);
  }
  function pick(preset: FluPreset) {
    setActivePreset((current) => (current === preset.id ? null : preset.id));
  }
  return (
    <>
      <FluPresetChips activePreset={activePreset} onPick={pick} />
      <FluDataTypeChips state={state} onChange={change} />
      <FluVirusTypeChips state={state} onChange={change} />
    </>
  );
}

function setup(onState?: (state: FluSearchState) => void) {
  const user = userEvent.setup();
  render(<Harness onState={onState} />);
  return user;
}

const presetRow = () => screen.getByRole("group", { name: "Predefined search" });
const dataTypeRow = () => screen.getByRole("radiogroup", { name: "Data Type" });
const virusTypeRow = () => screen.getByRole("group", { name: /^Virus Type/ });
const preset = (name: string) => within(presetRow()).getByRole("button", { name });
const dataType = (name: string) => within(dataTypeRow()).getByRole("radio", { name });
const virusType = (name: string) => within(virusTypeRow()).getByRole("checkbox", { name });

describe("Search Type chips", () => {
  describe("Predefined search (zero or one)", () => {
    it("are toggle buttons, none pressed at first", () => {
      setup();

      const chips = within(presetRow()).getAllByRole("button");
      expect(chips.map((chip) => chip.textContent)).toEqual(fluPresets.map((entry) => entry.label));
      for (const chip of chips) expect(chip).toHaveAttribute("aria-pressed", "false");
    });

    it("lights one at a time, and keeps the preset's name while it shows the clear mark", async () => {
      const user = setup();

      await user.click(preset("H5N1 Outbreak 2024"));
      expect(preset("H5N1 Outbreak 2024")).toHaveAttribute("aria-pressed", "true");
      // The X is decorative: the accessible name is the preset's alone.
      expect(preset("H5N1 Outbreak 2024")).toHaveAccessibleName("H5N1 Outbreak 2024");
      expect(preset("H5N1 Outbreak 2024").querySelector('[data-icon="inline-end"]')).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(preset("H5N1 Human 2.3.4.4b").querySelector('[data-icon="inline-end"]')).toBeNull();

      await user.click(preset("H5N1 Human 2.3.4.4b"));
      expect(preset("H5N1 Outbreak 2024")).toHaveAttribute("aria-pressed", "false");
      expect(preset("H5N1 Human 2.3.4.4b")).toHaveAttribute("aria-pressed", "true");
    });

    it("clears when the lit one is pressed again, leaving none lit", async () => {
      const user = setup();

      await user.click(preset("H5N1 Avian 2.3.2.1e"));
      await user.click(preset("H5N1 Avian 2.3.2.1e"));

      for (const chip of within(presetRow()).getAllByRole("button")) expect(chip).toHaveAttribute("aria-pressed", "false");
    });

    it("look apart from the choice chips: round pills, the lit one filled", async () => {
      const user = setup();

      expect(preset("H5N1 Outbreak 2024")).toHaveClass("rounded-full");
      expect(dataType("Protein")).not.toHaveClass("rounded-full");
      await user.click(preset("H5N1 Outbreak 2024"));
      expect(preset("H5N1 Outbreak 2024")).toHaveAttribute("data-variant", "default");
      expect(preset("H5N1 Avian 2.3.2.1e")).toHaveAttribute("data-variant", "field");
    });
  });

  describe("Data Type (exactly one)", () => {
    it("is a radio group with Genome / Strain checked", () => {
      setup();

      expect(within(dataTypeRow()).getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
        "Genome / Strain",
        "Protein",
      ]);
      expect(dataType("Genome / Strain")).toHaveAttribute("aria-checked", "true");
      expect(dataType("Protein")).toHaveAttribute("aria-checked", "false");
    });

    it("checks the pressed choice, and pressing the checked one keeps it checked", async () => {
      const user = setup();

      await user.click(dataType("Protein"));
      expect(dataType("Protein")).toHaveAttribute("aria-checked", "true");
      expect(dataType("Genome / Strain")).toHaveAttribute("aria-checked", "false");

      await user.click(dataType("Protein"));
      expect(dataType("Protein")).toHaveAttribute("aria-checked", "true");
    });

    it("is one tab stop, the checked choice, and the arrow keys move the choice and the focus", async () => {
      const onState = vi.fn();
      const user = setup(onState);

      expect(dataType("Genome / Strain")).toHaveAttribute("tabindex", "0");
      expect(dataType("Protein")).toHaveAttribute("tabindex", "-1");

      dataType("Genome / Strain").focus();
      await user.keyboard("{ArrowRight}");
      expect(dataType("Protein")).toHaveFocus();
      expect(dataType("Protein")).toHaveAttribute("aria-checked", "true");
      expect(dataType("Protein")).toHaveAttribute("tabindex", "0");
      expect(onState).toHaveBeenLastCalledWith(expect.objectContaining({ dataType: "protein" }));

      // It wraps, as a native radio group does.
      await user.keyboard("{ArrowDown}");
      expect(dataType("Genome / Strain")).toHaveFocus();
      expect(dataType("Genome / Strain")).toHaveAttribute("aria-checked", "true");

      await user.keyboard("{ArrowLeft}");
      expect(dataType("Protein")).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(dataType("Genome / Strain")).toHaveFocus();

      // Tab leaves the group rather than visiting the unchecked choice.
      await user.tab();
      expect(dataType("Protein")).not.toHaveFocus();
      expect(virusType("Influenza A")).toHaveFocus();
    });
  });

  describe("Virus Type (one or more)", () => {
    it("is a group of checkboxes with influenza A checked", () => {
      setup();

      const boxes = within(virusTypeRow()).getAllByRole("checkbox");
      expect(boxes.map((box) => box.textContent)).toEqual(["Influenza A", "Influenza B", "Influenza C", "Influenza D"]);
      expect(boxes.map((box) => box.getAttribute("aria-checked"))).toEqual(["true", "false", "false", "false"]);
    });

    it("toggles each type, and the last checked type cannot be unchecked", async () => {
      const onState = vi.fn();
      const user = setup(onState);

      await user.click(virusType("Influenza C"));
      expect(virusType("Influenza C")).toHaveAttribute("aria-checked", "true");
      expect(onState).toHaveBeenLastCalledWith(expect.objectContaining({ virusTypes: ["A", "C"] }));

      await user.click(virusType("Influenza A"));
      expect(virusType("Influenza A")).toHaveAttribute("aria-checked", "false");

      onState.mockClear();
      await user.click(virusType("Influenza C"));
      expect(virusType("Influenza C")).toHaveAttribute("aria-checked", "true");
      expect(onState).not.toHaveBeenCalled();
    });

    it("tells assistive tech why the only checked type stays checked, and only that type", async () => {
      const user = setup();
      const note = "At least one virus type stays selected.";

      // Influenza A is the only one checked: its description says so, and the others have none.
      expect(virusType("Influenza A")).toHaveAccessibleDescription(note);
      expect(virusType("Influenza B")).not.toHaveAccessibleDescription();
      expect(virusType("Influenza C")).not.toHaveAccessibleDescription();

      // With two checked, either can be unchecked: no note on any chip, and none left in the row.
      await user.click(virusType("Influenza B"));
      for (const name of ["Influenza A", "Influenza B", "Influenza C", "Influenza D"]) {
        expect(virusType(name)).not.toHaveAccessibleDescription();
      }
      expect(within(virusTypeRow()).queryByText(note)).toBeNull();

      // Back to one: the note follows the remaining chip.
      await user.click(virusType("Influenza A"));
      expect(virusType("Influenza A")).toHaveAttribute("aria-checked", "false");
      expect(virusType("Influenza B")).toHaveAccessibleDescription(note);
      expect(virusType("Influenza A")).not.toHaveAccessibleDescription();
    });

    it("makes each type a tab stop that Space toggles", async () => {
      const onState = vi.fn();
      const user = setup(onState);

      virusType("Influenza A").focus();
      await user.tab();
      expect(virusType("Influenza B")).toHaveFocus();
      await user.keyboard(" ");
      expect(virusType("Influenza B")).toHaveAttribute("aria-checked", "true");
      expect(onState).toHaveBeenLastCalledWith(expect.objectContaining({ virusTypes: ["A", "B"] }));

      await user.keyboard(" ");
      expect(virusType("Influenza B")).toHaveAttribute("aria-checked", "false");

      // Space on the last checked type leaves it checked.
      await user.tab({ shift: true });
      expect(virusType("Influenza A")).toHaveFocus();
      onState.mockClear();
      await user.keyboard(" ");
      expect(virusType("Influenza A")).toHaveAttribute("aria-checked", "true");
      expect(onState).not.toHaveBeenCalled();
    });
  });
});
