import { screen, within } from "@testing-library/react";

import type { FluSearchState } from "@/lib/influenza-search/types";

import {
  chip,
  distinctOptions,
  listedOptions,
  optionValue,
  pushedRql as pushedRqlOf,
  renderForm,
  searchButton,
} from "./form-test-utils";

const { mockPush, optionStates } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  optionStates: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/hooks/views/use-influenza-options", () => ({
  useInfluenzaOptions: (state: unknown) => {
    optionStates.push(state);
    return distinctOptions();
  },
}));

function pushedRql(): string {
  return pushedRqlOf(mockPush);
}

function lastOptionState(): FluSearchState {
  return optionStates[optionStates.length - 1] as FluSearchState;
}

const allSegments = ["PB2 (1)", "PB1 (2)", "PA (3)", "HA (4)", "NP (5)", "NA (6)", "M (7)", "NS (8)"];

function segmentBox(name: string) {
  return screen.getByRole("checkbox", { name });
}

/** A section's toggle, which (unlike a chip with the same name) is an expandable button. */
function sectionToggle(name: string) {
  return screen.queryAllByRole("button", { name }).find((button) => button.hasAttribute("aria-expanded"));
}

/** The influenza B subtype box: its label's text, "Subtype", also names the Subtype section when A is off. */
function fluBSubtypeBox() {
  return screen.getByRole("combobox", { name: "Influenza B subtype (select up to 5)" });
}

describe("InfluenzaSearch collapsible sections", () => {
  beforeEach(() => {
    mockPush.mockClear();
    optionStates.length = 0;
  });

  describe("which sections show", () => {
    it("shows Required Segments and Subtype and Classification, open, for a default genome search", () => {
      renderForm();

      expect(sectionToggle("Protein")).toBeUndefined();
      for (const name of ["Required Segments", "Subtype and Classification"])
        expect(sectionToggle(name), name).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText("Genomes must contain all selected segments.")).toBeInTheDocument();
    });

    it("shows Protein, with Gene and Product, instead of Required Segments for a protein search", async () => {
      const user = renderForm();
      await user.click(chip("Virus Type", "Influenza C"));
      await user.click(chip("Data Type", "Protein"));

      expect(sectionToggle("Protein")).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByLabelText("Gene")).toBeInTheDocument();
      expect(screen.getByLabelText("Product")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Required Segments" })).not.toBeInTheDocument();
      expect(screen.queryByRole("checkbox", { name: "PB2 (1)" })).not.toBeInTheDocument();
    });

    it("empties Gene and Product when the search is not a protein search again", async () => {
      const user = renderForm();
      await user.click(chip("Data Type", "Protein"));
      await user.click(screen.getByLabelText("Gene"));
      await user.click(await screen.findByRole("option", { name: new RegExp(optionValue("gene")) }));
      expect(screen.getByLabelText("Gene")).toHaveValue(optionValue("gene"));
      expect(lastOptionState().gene).toBe(optionValue("gene"));

      await user.click(chip("Data Type", "Genome / Strain"));

      expect(lastOptionState().gene).toBe("");
      expect(screen.queryByLabelText("Gene")).not.toBeInTheDocument();
    });

    it("names the Subtype section for what it holds, and leaves it out without influenza A or B", async () => {
      const user = renderForm();
      expect(sectionToggle("Subtype and Classification")).toBeInTheDocument();

      await user.click(chip("Virus Type", "Influenza B"));
      await user.click(chip("Virus Type", "Influenza A"));
      expect(sectionToggle("Subtype")).toBeInTheDocument();
      expect(sectionToggle("Subtype and Classification")).toBeUndefined();

      await user.click(chip("Virus Type", "Influenza C"));
      await user.click(chip("Virus Type", "Influenza B"));
      expect(sectionToggle("Subtype")).toBeUndefined();
      expect(sectionToggle("Subtype and Classification")).toBeUndefined();
    });

    it("opens and closes a section from its toggle, and Reset opens Required Segments again", async () => {
      const user = renderForm();
      const header = screen.getByRole("button", { name: "Required Segments" });

      await user.click(header);
      expect(header).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("checkbox", { name: "PB2 (1)" })).not.toBeInTheDocument();
      // The other sections keep their state.
      expect(screen.getByRole("button", { name: "Subtype and Classification" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );

      await user.click(screen.getByRole("button", { name: "Subtype and Classification" }));
      await user.click(screen.getByRole("button", { name: "Reset" }));

      expect(screen.getByRole("button", { name: "Required Segments" })).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("checkbox", { name: "PB2 (1)" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Subtype and Classification" })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    });

    it("draws each toggle as the service forms' collapsible bar, inside its level-2 heading", () => {
      renderForm();

      for (const name of ["Required Segments", "Subtype and Classification"]) {
        const toggle = sectionToggle(name);
        expect(toggle, name).toHaveClass("service-collapsible-trigger");
        expect(toggle, name).toHaveAttribute("type", "button");
        expect(toggle?.closest("h2"), name).toHaveTextContent(name);
        // The bar sits in the bordered service collapsible, whose panel is the region the toggle names.
        expect(toggle?.closest(".service-collapsible-container"), name).not.toBeNull();
        expect(screen.getByRole("region", { name })).toBeInTheDocument();
      }
    });

    it("opens and closes a section from the keyboard, without submitting the form", async () => {
      const user = renderForm();
      const toggle = sectionToggle("Required Segments");
      toggle?.focus();

      await user.keyboard("{Enter}");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      await user.keyboard(" ");
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(segmentBox("PB2 (1)")).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });
  });

  describe("segments", () => {
    it("lists the eight segments with their numbers, none selected", () => {
      renderForm();

      const labels = within(screen.getByRole("region", { name: "Required Segments" })).getAllByText(/./, {
        selector: "label",
      });
      expect(labels.map((label) => label.textContent)).toEqual(["Select all", ...allSegments]);
      for (const name of allSegments) expect(segmentBox(name), name).not.toBeChecked();
      expect(segmentBox("Select all")).not.toBeChecked();
    });

    it("Select all checks every segment, and unchecking one unchecks Select all", async () => {
      const user = renderForm();

      await user.click(segmentBox("Select all"));

      for (const name of allSegments) expect(segmentBox(name), name).toBeChecked();
      expect(lastOptionState().segments).toEqual(["PB2", "PB1", "PA", "HA", "NP", "NA", "M", "NS"]);

      await user.click(segmentBox("HA (4)"));

      expect(segmentBox("HA (4)")).not.toBeChecked();
      expect(segmentBox("Select all")).not.toBeChecked();
      expect(lastOptionState().segments).toHaveLength(7);

      await user.click(segmentBox("HA (4)"));
      expect(segmentBox("Select all")).toBeChecked();
    });

    it("Select all again clears them", async () => {
      const user = renderForm();

      await user.click(segmentBox("Select all"));
      await user.click(segmentBox("Select all"));

      for (const name of allSegments) expect(segmentBox(name), name).not.toBeChecked();
      expect(lastOptionState().segments).toEqual([]);
    });

    it("leaves NA out without influenza A or B, and Select all then means the other seven", async () => {
      const user = renderForm();
      await user.click(chip("Virus Type", "Influenza C"));
      await user.click(chip("Virus Type", "Influenza A"));
      expect(screen.queryByRole("checkbox", { name: "NA (6)" })).not.toBeInTheDocument();

      await user.click(segmentBox("Select all"));

      expect(lastOptionState().segments).toEqual(["PB2", "PB1", "PA", "HA", "NP", "M", "NS"]);
      expect(segmentBox("Select all")).toBeChecked();

      // NA comes back unchecked, so not every visible box is checked any more.
      await user.click(chip("Virus Type", "Influenza B"));
      expect(segmentBox("NA (6)")).not.toBeChecked();
      expect(segmentBox("Select all")).not.toBeChecked();
    });

    it("drops a checked NA when influenza A and B are both left", async () => {
      const user = renderForm();
      await user.click(segmentBox("NA (6)"));
      expect(lastOptionState().segments).toEqual(["NA"]);

      await user.click(chip("Virus Type", "Influenza C"));
      await user.click(chip("Virus Type", "Influenza A"));

      expect(lastOptionState().segments).toEqual([]);
    });

    it("searches for genomes holding every selected segment", async () => {
      const user = renderForm();

      await user.click(segmentBox("HA (4)"));
      await user.click(segmentBox("NA (6)"));
      await user.click(searchButton());

      const rql = pushedRql();
      expect(rql).toContain("in(segment,(HA,4))");
      expect(rql).toContain("in(segment,(NA,6))");
    });
  });

  describe("subtype and classification", () => {
    it("shows the influenza A fields and every clade select for a default form, and no influenza B field", () => {
      renderForm();

      for (const label of ["H Subtype", "N Subtype", "Full Subtype"])
        expect(screen.getByLabelText(label), label).toBeInTheDocument();
      for (const label of ["H1 Clade (Global)", "H1 Clade (US)", "H3 Clade", "H5 Clade", "Sub-clade"])
        expect(screen.getByLabelText(label), label).toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: /^Influenza B subtype/ })).not.toBeInTheDocument();
    });

    it("gives Full Subtype a row of its own, under H and N Subtype, so its five chips fit", () => {
      renderForm();

      const rowOf = (label: string) => screen.getByLabelText(label).closest(".service-card-row");
      expect(rowOf("H Subtype")).toBe(rowOf("N Subtype"));
      const fullRow = rowOf("Full Subtype");
      expect(fullRow).not.toBe(rowOf("H Subtype"));
      expect(within(fullRow as HTMLElement).getAllByRole("combobox")).toHaveLength(1);
    });

    it("offers H1 to H18 and N1 to N11 as numbers, and stores the number", async () => {
      const user = renderForm();

      const hOptions = await listedOptions(user, screen.getByLabelText("H Subtype"));
      expect(hOptions).toHaveLength(18);
      expect(hOptions[0]).toBe("H1");
      expect(hOptions[17]).toBe("H18");
      const nOptions = await listedOptions(user, screen.getByLabelText("N Subtype"));
      expect(nOptions).toHaveLength(11);
      expect(nOptions[10]).toBe("N11");

      await user.click(screen.getByLabelText("H Subtype"));
      await user.click(await screen.findByRole("option", { name: "H5" }));

      expect(screen.getByRole("button", { name: "Remove H5" })).toBeInTheDocument();
      expect(lastOptionState().haSubtype).toEqual(["5"]);
    });

    it("keeps only the clade selects an H subtype leaves relevant", async () => {
      const user = renderForm();

      await user.click(screen.getByLabelText("H Subtype"));
      await user.click(await screen.findByRole("option", { name: "H5" }));

      expect(screen.getByLabelText("H5 Clade")).toBeInTheDocument();
      expect(screen.getByLabelText("Sub-clade")).toBeInTheDocument();
      for (const label of ["H1 Clade (Global)", "H1 Clade (US)", "H3 Clade"])
        expect(screen.queryByLabelText(label), label).not.toBeInTheDocument();
    });

    it("follows a preset's full subtype: only the H5 clade and Sub-clade stay", async () => {
      const user = renderForm();

      await user.click(chip("Predefined search", "H5N1 Avian 2.3.2.1e"));

      expect(screen.getByLabelText("H5 Clade")).toHaveValue("2.3.2.1e");
      expect(screen.queryByLabelText("H3 Clade")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove H5N1" })).toBeInTheDocument();
    });

    it("shows only the influenza B field for influenza B alone, and both rows for A and B", async () => {
      const user = renderForm();

      await user.click(chip("Virus Type", "Influenza B"));
      expect(fluBSubtypeBox()).toBeInTheDocument();
      expect(screen.getByLabelText("H Subtype")).toBeInTheDocument();

      await user.click(chip("Virus Type", "Influenza A"));
      expect(fluBSubtypeBox()).toBeInTheDocument();
      for (const label of ["H Subtype", "N Subtype", "Full Subtype", "H3 Clade", "Sub-clade"])
        expect(screen.queryByLabelText(label), label).not.toBeInTheDocument();
    });

    it("empties the influenza A fields when A is left", async () => {
      const user = renderForm();
      await user.click(chip("Predefined search", "H5N1 Avian 2.3.2.1e"));
      expect(lastOptionState()).toEqual(expect.objectContaining({ fullSubtype: ["H5N1"], h5Clade: "2.3.2.1e" }));

      await user.click(chip("Virus Type", "Influenza B"));
      await user.click(chip("Virus Type", "Influenza A"));

      expect(lastOptionState()).toEqual(expect.objectContaining({ fullSubtype: [], h5Clade: "", haSubtype: [] }));
    });

    it("searches by H and N subtype while no full subtype is chosen, and by the full subtype otherwise", async () => {
      const user = renderForm();

      await user.click(screen.getByLabelText("H Subtype"));
      await user.click(await screen.findByRole("option", { name: "H5" }));
      await user.click(screen.getByLabelText("N Subtype"));
      await user.click(await screen.findByRole("option", { name: "N1" }));
      await user.click(searchButton());

      const rql = pushedRql();
      expect(rql).toContain("eq(h_type,5)");
      expect(rql).toContain("eq(n_type,1)");
      expect(rql).not.toContain("eq(subtype,");
    });
  });
});
