import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { fluAdvancedFields } from "@/lib/influenza-search/advanced-fields";
import type { FluSearchState } from "@/lib/influenza-search/types";
import { isDefaultFluState } from "@/lib/influenza-search/url-state";

import {
  distinctOptions,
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

type User = ReturnType<typeof userEvent.setup>;

/** The "Advanced options" section's toggle: the service forms' collapsible bar, named by its title. */
function advancedToggle() {
  return screen.getByRole("button", { name: "Advanced options" });
}

async function openAdvanced(user: User) {
  await user.click(advancedToggle());
}

/** Picks `label` in a row's field or operator select. */
async function choose(user: User, control: string, label: string) {
  await user.click(screen.getByRole("combobox", { name: control }));
  await user.click(await screen.findByRole("option", { name: label }));
  await waitFor(() => {
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
}

describe("InfluenzaSearch advanced options", () => {
  beforeEach(() => {
    mockPush.mockClear();
    optionStates.length = 0;
  });

  describe("the section", () => {
    it("is closed at first, under its heading, with its fields unmounted", () => {
      renderForm();

      const toggle = advancedToggle();
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveClass("service-collapsible-trigger");
      expect(toggle.closest("h2")).toHaveTextContent("Advanced options");
      for (const label of ["BioProject", "Submitted From", "Submitted To", "Source", "Passage"])
        expect(screen.queryByLabelText(label), label).not.toBeInTheDocument();
      expect(lastOptionState().showAdvanced).toBe(false);
    });

    it("opens to the legacy intro and its fields", async () => {
      const user = renderForm();

      await openAdvanced(user);

      expect(advancedToggle()).toHaveAttribute("aria-expanded", "true");
      const panel = screen.getByRole("region", { name: "Advanced options" });
      expect(
        within(panel).getByText(
          "Filter by BioProject, submission date, isolation source, passage history, and additional criteria.",
        ),
      ).toBeInTheDocument();
      for (const label of ["BioProject", "Submitted From", "Submitted To", "Source", "Passage"])
        expect(within(panel).getByLabelText(label), label).toBeInTheDocument();
      expect(screen.getByLabelText("BioProject")).toHaveAttribute("placeholder", "e.g. PRJNA1102327");
      expect(screen.getByLabelText("Submitted From")).toHaveAttribute("placeholder", "YYYY-MM-DD");
      expect(within(panel).getByText("Additional Criteria")).toBeInTheDocument();
      // The source and passage lists are read once the section is open (the hook gates on this).
      expect(lastOptionState().showAdvanced).toBe(true);
    });

    it("closes again, and a closed section still searches with what it holds", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByLabelText("BioProject"), "PRJNA1102327");

      await user.click(advancedToggle());

      expect(advancedToggle()).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByLabelText("BioProject")).not.toBeInTheDocument();
      await user.click(searchButton());
      expect(pushedRql()).toContain("eq(bioproject_accession,PRJNA1102327)");
    });

    it("Reset empties it and closes it", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByLabelText("BioProject"), "PRJNA1102327");
      await user.click(screen.getByRole("button", { name: "Add row" }));

      await user.click(screen.getByRole("button", { name: "Reset" }));

      expect(advancedToggle()).toHaveAttribute("aria-expanded", "false");
      expect(lastOptionState()).toEqual(
        expect.objectContaining({ bioproject: "", advanced: [], showAdvanced: false }),
      );
      await openAdvanced(user);
      expect(screen.getByLabelText("BioProject")).toHaveValue("");
      expect(screen.queryByRole("group", { name: "Additional criteria row 2" })).not.toBeInTheDocument();
    });
  });

  describe("BioProject, source, passage and the submission dates", () => {
    it("search by BioProject, source and passage", async () => {
      const user = renderForm();
      await openAdvanced(user);

      await user.type(screen.getByLabelText("BioProject"), "PRJNA1102327");
      await user.click(screen.getByLabelText("Source"));
      await user.click(await screen.findByRole("option", { name: /isolationSource value/ }));
      await user.click(screen.getByLabelText("Passage"));
      await user.click(await screen.findByRole("option", { name: /passage value/ }));
      await user.click(searchButton());

      const rql = pushedRql();
      expect(rql).toContain("eq(bioproject_accession,PRJNA1102327)");
      expect(rql).toContain("eq(isolation_source,");
      expect(rql).toContain("eq(passage,");
    });

    it("search by submission date, and a malformed one is marked and reported", async () => {
      const user = renderForm();
      await openAdvanced(user);
      const from = screen.getByLabelText("Submitted From");

      await user.type(from, "2024-13");
      expect(from).toHaveAttribute("aria-invalid", "true");
      expect(from).toHaveAccessibleDescription("Enter YYYY, YYYY-MM, or YYYY-MM-DD");
      await user.click(searchButton());
      expect(screen.getByRole("alert")).toHaveTextContent("Submitted From must be YYYY, YYYY-MM or YYYY-MM-DD.");
      expect(mockPush).not.toHaveBeenCalled();

      await user.clear(from);
      await user.type(from, "2024-01-01");
      await user.type(screen.getByLabelText("Submitted To"), "2024-06");
      await user.click(searchButton());

      expect(pushedRql()).toContain("completion_date");
    });

    it("writes a submission date from the calendar", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByLabelText("Submitted From"), "2024-05-01");

      await user.click(screen.getByRole("button", { name: "Pick Submitted From date" }));
      await user.click(await screen.findByRole("button", { name: /May 15, 2024/ }));

      expect(screen.getByLabelText("Submitted From")).toHaveValue("2024-05-15");
    });
  });

  describe("additional criteria", () => {
    it("starts with one row that has no operator and no remove button, and an add button", async () => {
      const user = renderForm();
      await openAdvanced(user);

      const row = screen.getByRole("group", { name: "Additional criteria row 1" });
      expect(within(row).queryByRole("combobox", { name: "Row 1 operator" })).not.toBeInTheDocument();
      expect(within(row).getByRole("combobox", { name: "Row 1 field" })).toBeInTheDocument();
      expect(within(row).getByRole("textbox", { name: "Row 1 value" })).toBeInTheDocument();
      expect(within(row).queryByRole("button", { name: /^Remove row/ })).not.toBeInTheDocument();
      expect(within(row).getByRole("button", { name: "Add row" })).toBeInTheDocument();
      // Nothing is added to the search until someone edits the row.
      expect(lastOptionState().advanced).toEqual([]);
    });

    it("offers exactly the searchable fields, under their groups", async () => {
      const user = renderForm();
      await openAdvanced(user);

      await user.click(screen.getByRole("combobox", { name: "Row 1 field" }));
      const options = await screen.findAllByRole("option");

      // Season, the host age, sequencing depth and the date-range collection date are not offered.
      expect(options.map((option) => option.textContent)).toEqual(fluAdvancedFields.map((field) => field.label));
    });

    it("adds a row with an operator and a remove button, and removes it again", async () => {
      const user = renderForm();
      await openAdvanced(user);

      await user.click(screen.getByRole("button", { name: "Add row" }));

      const second = screen.getByRole("group", { name: "Additional criteria row 2" });
      expect(within(second).getByRole("combobox", { name: "Row 2 operator" })).toHaveTextContent("AND");
      expect(within(second).queryByRole("button", { name: "Add row" })).not.toBeInTheDocument();
      expect(lastOptionState().advanced).toHaveLength(2);

      await user.click(within(second).getByRole("button", { name: "Remove row 2" }));

      expect(screen.queryByRole("group", { name: "Additional criteria row 2" })).not.toBeInTheDocument();
      // One never-edited row left is the same as no rows.
      expect(lastOptionState().advanced).toEqual([]);
    });

    it("keeps an edited row when the rows after it are removed", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByRole("textbox", { name: "Row 1 value" }), "ABC");
      await user.click(screen.getByRole("button", { name: "Add row" }));

      await user.click(screen.getByRole("button", { name: "Remove row 2" }));

      expect(lastOptionState().advanced).toEqual([
        expect.objectContaining({ column: "genome_id", kind: "str", value: "ABC" }),
      ]);
      expect(screen.getByRole("textbox", { name: "Row 1 value" })).toHaveValue("ABC");
    });

    it("leaves the state as it starts when a lone row is edited and then cleared", async () => {
      const user = renderForm();
      await openAdvanced(user);
      const value = screen.getByRole("textbox", { name: "Row 1 value" });

      await user.type(value, "ab");
      expect(lastOptionState().advanced).toHaveLength(1);
      await user.clear(value);

      expect(lastOptionState().advanced).toEqual([]);
      expect(isDefaultFluState({ ...lastOptionState(), showAdvanced: false })).toBe(true);
      expect(screen.getByRole("textbox", { name: "Row 1 value" })).toHaveValue("");
    });

    it("keeps a lone row whose field was changed, even with no value", async () => {
      const user = renderForm();
      await openAdvanced(user);

      await choose(user, "Row 1 field", "Genome Name");

      expect(lastOptionState().advanced).toEqual([{ op: "AND", column: "genome_name", kind: "str", value: "" }]);
      expect(screen.getByRole("combobox", { name: "Row 1 field" })).toHaveTextContent("Genome Name");
    });

    describe("focus after a removal", () => {
      it("moves to the Remove button of the row above when the last row goes", async () => {
        const user = renderForm();
        await openAdvanced(user);
        await user.click(screen.getByRole("button", { name: "Add row" }));
        await user.click(screen.getByRole("button", { name: "Add row" }));

        await user.click(screen.getByRole("button", { name: "Remove row 3" }));

        expect(screen.queryByRole("group", { name: "Additional criteria row 3" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Remove row 2" })).toHaveFocus();
      });

      it("moves to Add row when only the first row is left", async () => {
        const user = renderForm();
        await openAdvanced(user);
        await user.click(screen.getByRole("button", { name: "Add row" }));

        await user.click(screen.getByRole("button", { name: "Remove row 2" }));

        expect(screen.getByRole("button", { name: "Add row" })).toHaveFocus();
      });

      it("works from the keyboard", async () => {
        const user = renderForm();
        await openAdvanced(user);
        await user.click(screen.getByRole("button", { name: "Add row" }));
        await user.click(screen.getByRole("button", { name: "Add row" }));
        screen.getByRole("button", { name: "Remove row 3" }).focus();

        await user.keyboard("{Enter}");

        expect(screen.getByRole("button", { name: "Remove row 2" })).toHaveFocus();
        await user.keyboard("{Enter}");
        expect(screen.getByRole("button", { name: "Add row" })).toHaveFocus();
      });

      it("leaves focus on a Remove button when a row in the middle goes", async () => {
        const user = renderForm();
        await openAdvanced(user);
        await user.click(screen.getByRole("button", { name: "Add row" }));
        await user.click(screen.getByRole("button", { name: "Add row" }));

        await user.click(screen.getByRole("button", { name: "Remove row 2" }));

        expect(screen.getByRole("button", { name: "Remove row 2" })).toHaveFocus();
      });
    });

    it("removes a row from the middle and renumbers the rest", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByRole("textbox", { name: "Row 1 value" }), "one");
      await user.click(screen.getByRole("button", { name: "Add row" }));
      await user.type(screen.getByRole("textbox", { name: "Row 2 value" }), "two");
      await user.click(screen.getByRole("button", { name: "Add row" }));
      await user.type(screen.getByRole("textbox", { name: "Row 3 value" }), "three");

      await user.click(screen.getByRole("button", { name: "Remove row 2" }));

      expect(screen.getByRole("textbox", { name: "Row 1 value" })).toHaveValue("one");
      expect(screen.getByRole("textbox", { name: "Row 2 value" })).toHaveValue("three");
      expect(screen.queryByRole("textbox", { name: "Row 3 value" })).not.toBeInTheDocument();
    });

    it("excludes the second criterion with NOT", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByRole("textbox", { name: "Row 1 value" }), "keep");
      await user.click(screen.getByRole("button", { name: "Add row" }));
      await choose(user, "Row 2 field", "Genome Name");
      await user.type(screen.getByRole("textbox", { name: "Row 2 value" }), "skip");
      await choose(user, "Row 2 operator", "NOT");

      expect(screen.getByRole("combobox", { name: "Row 2 operator" })).toHaveTextContent("NOT");
      await user.click(searchButton());

      const rql = pushedRql();
      expect(rql).toContain("eq(genome_id,keep)");
      expect(rql).toContain("not(eq(genome_name,skip))");
    });

    it("negates a NOT row even when the row above it is empty", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.click(screen.getByRole("button", { name: "Add row" }));
      await user.type(screen.getByRole("textbox", { name: "Row 2 value" }), "skip");
      await choose(user, "Row 2 operator", "NOT");
      await user.click(searchButton());

      const rql = pushedRql();
      expect(rql).toContain("not(eq(genome_id,skip))");
      expect(rql).not.toMatch(/(?<!not\()eq\(genome_id,skip\)/);
    });

    it("joins the second criterion with OR", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByRole("textbox", { name: "Row 1 value" }), "one");
      await user.click(screen.getByRole("button", { name: "Add row" }));
      await user.type(screen.getByRole("textbox", { name: "Row 2 value" }), "two");
      await choose(user, "Row 2 operator", "OR");
      await user.click(searchButton());

      expect(pushedRql()).toContain("or(eq(genome_id,one),eq(genome_id,two))");
    });

    it("gives a numeric field a from/to range, and honours its number type", async () => {
      const user = renderForm();
      await openAdvanced(user);

      await choose(user, "Row 1 field", "Size");
      expect(screen.queryByRole("textbox", { name: "Row 1 value" })).not.toBeInTheDocument();
      const from = screen.getByRole("textbox", { name: "Row 1 from" });
      expect(from).toHaveAttribute("inputmode", "numeric");
      expect(screen.getByRole("textbox", { name: "Row 1 to" })).toHaveAttribute("inputmode", "numeric");

      await choose(user, "Row 1 field", "GC Content");
      expect(screen.getByRole("textbox", { name: "Row 1 from" })).toHaveAttribute("inputmode", "decimal");
    });

    it("searches a numeric range, and refuses a fraction on a whole-number field", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await choose(user, "Row 1 field", "Size");

      await user.type(screen.getByRole("textbox", { name: "Row 1 from" }), "12.5");
      await user.click(searchButton());
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Additional criteria row 1: Size From must be a whole number.",
      );
      expect(mockPush).not.toHaveBeenCalled();

      await user.clear(screen.getByRole("textbox", { name: "Row 1 from" }));
      await user.type(screen.getByRole("textbox", { name: "Row 1 from" }), "13000");
      await user.type(screen.getByRole("textbox", { name: "Row 1 to" }), "14000");
      await user.click(searchButton());

      expect(pushedRql()).toContain("genome_length");
      expect(pushedRql()).toContain("13000");
    });

    it("gives a date field two date boxes with calendars", async () => {
      const user = renderForm();
      await openAdvanced(user);

      await choose(user, "Row 1 field", "Date Modified");

      const from = screen.getByRole("textbox", { name: "Row 1 start date" });
      expect(from).toHaveAttribute("placeholder", "YYYY-MM-DD");
      expect(screen.getByRole("textbox", { name: "Row 1 end date" })).toBeInTheDocument();
      await user.type(from, "2024-13");
      expect(from).toHaveAttribute("aria-invalid", "true");

      await user.clear(from);
      await user.type(from, "2024-05-01");
      await user.click(screen.getByRole("button", { name: "Pick row 1 start date" }));
      await user.click(await screen.findByRole("button", { name: /May 15, 2024/ }));
      expect(from).toHaveValue("2024-05-15");
      expect(lastOptionState().advanced).toEqual([
        expect.objectContaining({ column: "date_modified", kind: "date", from: "2024-05-15" }),
      ]);
    });

    it("starts the row over when its field changes", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.type(screen.getByRole("textbox", { name: "Row 1 value" }), "keep");
      await choose(user, "Row 1 field", "Size");
      await user.type(screen.getByRole("textbox", { name: "Row 1 from" }), "1");

      await choose(user, "Row 1 field", "Genome Name");

      expect(screen.getByRole("textbox", { name: "Row 1 value" })).toHaveValue("");
      expect(lastOptionState().advanced).toEqual([
        { op: "AND", column: "genome_name", kind: "str", value: "" },
      ]);
    });

    it("ignores an empty row when it searches", async () => {
      const user = renderForm();
      await openAdvanced(user);
      await user.click(screen.getByRole("button", { name: "Add row" }));
      await user.click(searchButton());

      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(pushedRql()).not.toContain("genome_id");
    });
  });
});
