import { screen, within } from "@testing-library/react";

import { fluOptionKeys, type FluOptionKey } from "@/lib/influenza-search/option-lists";
import type { FluSearchState } from "@/lib/influenza-search/types";
import { featureListHref } from "@/lib/views/hrefs";

import {
  chip,
  chipRow,
  distinctOptions,
  listRetries,
  listedOptions,
  optionValue,
  pushedRql as pushedRqlOf,
  renderForm,
  renderFormFromBookmark,
  searchButton,
  seasonError,
  tabTo,
} from "./form-test-utils";

const { mockPush, optionStates, failingLists, retryingLists } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  optionStates: [] as unknown[],
  failingLists: [] as FluOptionKey[],
  retryingLists: [] as FluOptionKey[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

// The option lists have their own MSW tests (use-influenza-options.test.tsx);
// here every list is settled with a value of its own, and the state each render asks with is kept.
vi.mock("@/hooks/views/use-influenza-options", () => ({
  useInfluenzaOptions: (state: unknown) => {
    optionStates.push(state);
    return distinctOptions({ failing: failingLists, retrying: retryingLists });
  },
}));

function pushedRql(): string {
  return pushedRqlOf(mockPush);
}

function lastOptionState(): FluSearchState {
  return optionStates[optionStates.length - 1] as FluSearchState;
}

function expectDefaults() {
  expect(chip("Data Type", "Genome / Strain")).toHaveAttribute("aria-checked", "true");
  expect(chip("Data Type", "Protein")).toHaveAttribute("aria-checked", "false");
  expect(chip("Virus Type", "Influenza A")).toHaveAttribute("aria-checked", "true");
  for (const name of ["Influenza B", "Influenza C", "Influenza D"])
    expect(chip("Virus Type", name)).toHaveAttribute("aria-checked", "false");
  expect(screen.getByRole("checkbox", { name: "Exclude deprecated" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Complete genome only" })).not.toBeChecked();
  expect(screen.getByLabelText("Collected From")).toHaveValue("");
  expect(screen.getByLabelText("Collected To")).toHaveValue("");
  expect(screen.getByLabelText("Strain Name")).toHaveValue("");
  expect(screen.queryByRole("list", { name: /^Selected:/ })).not.toBeInTheDocument();
  for (const preset of ["H5N1 Outbreak 2024", "H5N1 Avian 2.3.2.1e", "H5N1 Human 2.3.4.4b"])
    expect(chip("Presets", preset)).toHaveAttribute("aria-pressed", "false");
}

describe("InfluenzaSearch", () => {
  beforeEach(() => {
    mockPush.mockClear();
    optionStates.length = 0;
    failingLists.length = 0;
    retryingLists.length = 0;
  });

  it("shows the page header with the legacy title and subtitle", () => {
    renderForm();

    expect(screen.getByRole("heading", { level: 1, name: "Search Influenza Data" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Search influenza genomes and proteins using subtype, host, geography, date, and sequence metadata.",
      ),
    ).toBeInTheDocument();
  });

  it("starts on a genome search of influenza A without deprecated genomes, and offers no Segment type", () => {
    renderForm();

    expectDefaults();
    const dataTypes = within(chipRow("Data Type")).getAllByRole("radio");
    // No Segment chip (the Required Segments section is not a data type).
    expect(dataTypes.map((button) => button.textContent)).toEqual(["Genome / Strain", "Protein"]);
    const notice = document.getElementById("flu-search-notice");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toBeEmptyDOMElement();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("groups the fields into three named service cards, in the legacy order", () => {
    renderForm();

    const card = (name: string) => screen.getByRole("group", { name });
    const cards = ["Search Type", "Host, Geography and Date", "Refine Search"].map(card);
    for (const element of cards) expect(element).toHaveAttribute("data-slot", "card");
    // In page order.
    for (const [index, element] of cards.slice(1).entries())
      expect(cards[index].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The presets sit on the card's title line, named by their visible "Presets" label.
    expect(within(card("Search Type")).getByRole("group", { name: "Presets" })).toBeInTheDocument();
    expect(within(card("Search Type")).getByRole("checkbox", { name: "Exclude deprecated" })).toBeInTheDocument();
    for (const label of ["Host Group", "Host", "Continent", "Country", "Collected From", "Collected To", "Season"])
      expect(within(card("Host, Geography and Date")).getByLabelText(label), label).toBeInTheDocument();
    // The checkbox shows a short label; its name starts with that text (WCAG 2.5.3) and goes on with the full wording.
    expect(
      within(card("Host, Geography and Date")).getByRole("checkbox", {
        name: "Full dates only (full collection dates only, YYYY-MM-DD)",
      }),
    ).toBeInTheDocument();
    // State joins them once the United States is a chosen country (influenza-search-state.test.tsx).
    expect(within(card("Host, Geography and Date")).queryByLabelText("State")).not.toBeInTheDocument();
    // Strain and Sequence is the Refine card's first plain section.
    const strain = within(card("Refine Search")).getByRole("group", { name: "Strain and Sequence" });
    for (const label of ["Strain Name", "Genome length (bp)", "Accessions"])
      expect(within(strain).getByLabelText(label), label).toBeInTheDocument();
    for (const name of ["Strain and Sequence", "Required Segments", "Subtype and Classification", "Advanced options"])
      expect(within(card("Refine Search")).getByRole("heading", { level: 2, name }), name).toBeInTheDocument();
  });

  it("ends with the service forms' Reset and Search row", () => {
    renderForm();

    const reset = screen.getByRole("button", { name: "Reset" });
    expect(reset).toHaveAttribute("type", "button");
    expect(searchButton()).toHaveAttribute("type", "submit");
    const row = reset.closest(".service-form-controls");
    expect(row).not.toBeNull();
    expect(row).toContainElement(searchButton());
  });

  it("associates every label with its control", () => {
    renderForm();

    // Base UI draws a checkbox as a span beside a hidden input, and the label names both.
    for (const label of [
      "Exclude deprecated",
      "Full dates only (full collection dates only, YYYY-MM-DD)",
      "Complete genome only",
    ])
      expect(screen.getByRole("checkbox", { name: label }), label).toBeInTheDocument();
    for (const label of [
      "Host Group",
      "Host",
      "Continent",
      "Country",
      "Collected From",
      "Collected To",
      "Season",
      "Strain Name",
      "Genome length (bp)",
      "Accessions",
    ])
      expect(screen.getByLabelText(label), label).toBeInTheDocument();
    expect(screen.getByLabelText("Strain Name")).toHaveAttribute("placeholder", "e.g. A/cattle/Maryland/546/2024");
    expect(screen.getByLabelText("Accessions")).toHaveAttribute("placeholder", "e.g. CY098641, CY098642");
    expect(screen.getByLabelText("Accessions")).toHaveAccessibleDescription(
      "GenBank sequence accessions, separated by commas, spaces, or newlines. Version suffixes are ignored.",
    );
    expect(screen.getByLabelText("Host")).toHaveAccessibleName("Host (select up to 5)");
    expect(screen.getByLabelText("Country")).toHaveAccessibleName("Country (select up to 5)");
    expect(screen.getByLabelText("Genome length (bp)")).toHaveAttribute("placeholder", "1600");
    expect(screen.getByRole("textbox", { name: "Genome length (bp) to" })).toHaveAttribute("placeholder", "2400");
  });

  describe("predefined searches", () => {
    it("fill the form, and Search opens the genome list for that query", async () => {
      const user = renderForm();

      await user.click(chip("Presets", "H5N1 Outbreak 2024"));

      expect(chip("Presets", "H5N1 Outbreak 2024")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByLabelText("Collected From")).toHaveValue("2024-01-01");
      expect(screen.getByLabelText("Collected To")).toHaveValue("2026-12-31");
      expect(screen.getByRole("checkbox", { name: "Complete genome only" })).toBeChecked();
      expect(lastOptionState().fullSubtype).toEqual(["H5N1"]);

      await user.click(searchButton());

      const rql = pushedRql();
      expect(rql).toContain("eq(subtype,H5N1)");
      expect(rql).toContain("eq(genome_status,Complete)");
      expect(rql).toContain("ne(genome_status,Deprecated)");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("start from a reset form: a second preset drops the first one's values", async () => {
      const user = renderForm();

      await user.click(chip("Presets", "H5N1 Outbreak 2024"));
      await user.click(chip("Presets", "H5N1 Human 2.3.4.4b"));

      expect(chip("Presets", "H5N1 Outbreak 2024")).toHaveAttribute("aria-pressed", "false");
      expect(chip("Presets", "H5N1 Human 2.3.4.4b")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByLabelText("Collected From")).toHaveValue("");
      expect(screen.getByRole("checkbox", { name: "Complete genome only" })).not.toBeChecked();
      expect(screen.getByLabelText("Host Group")).toHaveValue("Human");
      expect(screen.getByRole("button", { name: "Remove Human" })).toBeInTheDocument();
      expect(lastOptionState()).toEqual(
        expect.objectContaining({ hostGroup: "Human", hostName: ["Human"], h5Clade: "2.3.4.4b" }),
      );
    });

    it("reset the form when the active one is pressed again", async () => {
      const user = renderForm();

      await user.click(chip("Presets", "H5N1 Outbreak 2024"));
      await user.click(chip("Presets", "H5N1 Outbreak 2024"));

      expectDefaults();
      expect(lastOptionState().fullSubtype).toEqual([]);
    });
  });

  describe("data type", () => {
    it("Protein hides Complete genome only, relabels the length range, and Search opens the feature list", async () => {
      const user = renderForm();

      await user.click(screen.getByRole("checkbox", { name: "Complete genome only" }));
      await user.click(chip("Data Type", "Protein"));

      expect(chip("Data Type", "Protein")).toHaveAttribute("aria-checked", "true");
      expect(screen.queryByRole("checkbox", { name: "Complete genome only" })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Protein length (aa)")).toBeInTheDocument();
      expect(screen.queryByLabelText("Genome length (bp)")).not.toBeInTheDocument();

      await user.type(screen.getByLabelText("Protein length (aa)"), "500");
      await user.click(searchButton());

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      const rql = "and(in(feature_type,(CDS,mat_peptide)),genome(and(eq(taxon_lineage_ids,2955291),ne(genome_status,Deprecated))),ge(aa_length,500))";
      expect(pushedRqlOf(mockPush, "/feature")).toBe(rql);
      expect(mockPush).toHaveBeenCalledWith(featureListHref({ rql }));
    });

    it("Complete genome only empties and disables the genome length range", async () => {
      const user = renderForm();

      await user.type(screen.getByLabelText("Genome length (bp)"), "1600");
      await user.click(screen.getByRole("checkbox", { name: "Complete genome only" }));

      expect(screen.getByLabelText("Genome length (bp)")).toHaveValue("");
      expect(screen.getByLabelText("Genome length (bp)")).toBeDisabled();
      expect(screen.getByRole("textbox", { name: "Genome length (bp) to" })).toBeDisabled();
    });
  });

  describe("virus type", () => {
    it("toggles each type on and off", async () => {
      const user = renderForm();

      await user.click(chip("Virus Type", "Influenza B"));
      expect(chip("Virus Type", "Influenza B")).toHaveAttribute("aria-checked", "true");
      expect(lastOptionState().virusTypes).toEqual(["A", "B"]);

      await user.click(chip("Virus Type", "Influenza A"));
      expect(chip("Virus Type", "Influenza A")).toHaveAttribute("aria-checked", "false");
      expect(lastOptionState().virusTypes).toEqual(["B"]);
    });

    it("keeps the last selected type selected, without a state update", async () => {
      const user = renderForm();
      const rendersBefore = optionStates.length;

      await user.click(chip("Virus Type", "Influenza A"));

      expect(chip("Virus Type", "Influenza A")).toHaveAttribute("aria-checked", "true");
      expect(lastOptionState().virusTypes).toEqual(["A"]);
      // Every state update re-renders the form (which asks the options hook again).
      expect(optionStates).toHaveLength(rendersBefore);
    });
  });

  describe("collection dates", () => {
    it("marks a malformed date in place, and Search reports it without leaving the page", async () => {
      const user = renderForm();
      const from = screen.getByLabelText("Collected From");

      await user.type(from, "2024-13");

      expect(from).toHaveAttribute("aria-invalid", "true");
      expect(from).toHaveAccessibleDescription("Enter YYYY, YYYY-MM, or YYYY-MM-DD");

      await user.click(searchButton());

      expect(screen.getByRole("alert")).toHaveTextContent("Collected From must be YYYY, YYYY-MM or YYYY-MM-DD.");
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("takes focus to the errors after a failed Search, and leaves it on Search after a successful one", async () => {
      const user = renderForm();
      const from = screen.getByLabelText("Collected From");

      await user.type(from, "20x");
      await user.click(searchButton());
      // The error summary pattern: the pinned Search button may be far from where the errors render.
      expect(screen.getByRole("alert")).toHaveFocus();

      // Pressed again without an edit, the errors stay and take focus again.
      await user.click(searchButton());
      expect(screen.getByRole("alert")).toHaveFocus();

      await user.clear(from);
      await user.type(from, "2020");
      await user.click(searchButton());

      expect(mockPush).toHaveBeenCalledTimes(1);
      expect(searchButton()).toHaveFocus();
    });

    it("accepts a year or a month, and Search reports a From later than To", async () => {
      const user = renderForm();
      const from = screen.getByLabelText("Collected From");
      const to = screen.getByLabelText("Collected To");

      await user.type(from, "2025");
      await user.type(to, "2024-06");

      expect(from).not.toHaveAttribute("aria-invalid");
      expect(to).not.toHaveAttribute("aria-invalid");

      await user.click(searchButton());

      expect(screen.getByRole("alert")).toHaveTextContent("Collected From must not be later than Collected To.");
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("clears the error list once a corrected search runs", async () => {
      const user = renderForm();
      const from = screen.getByLabelText("Collected From");

      await user.type(from, "20x");
      await user.click(searchButton());
      expect(screen.getByRole("alert")).toBeInTheDocument();

      await user.clear(from);
      await user.type(from, "2020");
      await user.click(searchButton());

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(pushedRql()).toContain("collection_date");
    });

    it("drops the Search errors as soon as the form is edited", async () => {
      const user = renderForm();

      await user.type(screen.getByLabelText("Collected From"), "20x");
      await user.click(searchButton());
      expect(screen.getByRole("alert")).toHaveTextContent("Collected From must be YYYY, YYYY-MM or YYYY-MM-DD.");

      // Any edit, not only one that fixes the date: the message describes a form that is gone.
      await user.type(screen.getByLabelText("Strain Name"), "A");

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it("writes a full date from the calendar", async () => {
      const user = renderForm();
      const to = screen.getByLabelText("Collected To");
      await user.type(to, "2024-05-01");

      await user.click(screen.getByRole("button", { name: "Pick Collected To date" }));
      await user.click(await screen.findByRole("button", { name: /May 15, 2024/ }));

      expect(to).toHaveValue("2024-05-15");
    });
  });

  describe("option lists", () => {
    // Each control lists the one value its own list holds (`distinctOptions`) and nothing else's.
    // State is checked in influenza-search-state.test.tsx: its control needs the United States chosen.
    const singleSelects: readonly (readonly [label: string, key: FluOptionKey])[] = [
      ["Continent", "geographicGroup"],
      ["Season", "season"],
      ["H1 Clade (Global)", "h1CladeGlobal"],
      ["H1 Clade (US)", "h1CladeUs"],
      ["H3 Clade", "h3Clade"],
      ["H5 Clade", "h5Clade"],
      ["Sub-clade", "subclade"],
    ];
    const multiSelects: readonly (readonly [label: string, key: FluOptionKey])[] = [
      ["Host", "hostName"],
      ["Country", "isolationCountry"],
      ["Full Subtype", "fullSubtype"],
    ];

    it("gives each control the list that is its own", async () => {
      const user = renderForm();

      for (const [label, key] of singleSelects)
        expect(await listedOptions(user, screen.getByLabelText(label)), label).toEqual([
          "Any",
          `${optionValue(key)}1`,
        ]);
      for (const [label, key] of multiSelects)
        expect(await listedOptions(user, screen.getByLabelText(label)), label).toEqual([`${optionValue(key)}1`]);
    });

    it("gives the controls that appear with a virus type, a data type or the advanced options their own list", async () => {
      const user = renderForm();

      await user.click(chip("Virus Type", "Influenza B"));
      expect(await listedOptions(user, screen.getByLabelText("Subtype"))).toEqual([
        `${optionValue("fluBSubtype")}1`,
      ]);

      await user.click(chip("Data Type", "Protein"));
      expect(await listedOptions(user, screen.getByLabelText("Gene"))).toEqual(["Any", `${optionValue("gene")}1`]);
      expect(await listedOptions(user, screen.getByLabelText("Product"))).toEqual([
        "Any",
        `${optionValue("product")}1`,
      ]);

      await user.click(screen.getByRole("button", { name: "Advanced options" }));
      expect(await listedOptions(user, screen.getByLabelText("Source"))).toEqual([
        "Any",
        `${optionValue("isolationSource")}1`,
      ]);
      expect(await listedOptions(user, screen.getByLabelText("Passage"))).toEqual([
        "Any",
        `${optionValue("passage")}1`,
      ]);
    });

    it("puts a failed list's own message on its control and on no other", () => {
      failingLists.push("season");
      renderForm();

      expect(screen.getByLabelText("Season")).toHaveAccessibleDescription(seasonError);
      expect(screen.getByText(seasonError)).toBeInTheDocument();
      expect(screen.getAllByText(seasonError)).toHaveLength(1);
      for (const label of ["Continent", "Host", "Country", "Full Subtype", "Sub-clade"])
        expect(screen.getByLabelText(label), label).not.toHaveAccessibleDescription(seasonError);
    });

    it("gives the failed list a Retry that reads that list again, and no other list one", async () => {
      failingLists.push("season");
      const user = renderForm();

      const retryButtons = screen.getAllByRole("button", { name: "Retry" });
      expect(retryButtons).toHaveLength(1);
      expect(within(screen.getByRole("alert")).getByText(seasonError)).toBeInTheDocument();
      await user.click(retryButtons[0]);

      expect(listRetries.season.retry).toHaveBeenCalledTimes(1);
    });
  });

  describe("every option list's Retry", () => {
    // Every control that reads a list, by its label, with the list its Retry must read again.
    const controls: readonly (readonly [label: string, key: FluOptionKey])[] = [
      ["Continent", "geographicGroup"],
      ["Country", "isolationCountry"],
      ["State", "stateProvince"],
      ["Host", "hostName"],
      ["Season", "season"],
      ["Full Subtype", "fullSubtype"],
      ["Subtype", "fluBSubtype"],
      ["H1 Clade (Global)", "h1CladeGlobal"],
      ["H1 Clade (US)", "h1CladeUs"],
      ["H3 Clade", "h3Clade"],
      ["H5 Clade", "h5Clade"],
      ["Sub-clade", "subclade"],
      ["Gene", "gene"],
      ["Product", "product"],
      ["Source", "isolationSource"],
      ["Passage", "passage"],
    ];

    it("covers every list", () => {
      expect(controls.map(([, key]) => key).sort()).toEqual([...fluOptionKeys].sort());
    });

    it.each(controls)("%s: reads its own list again, and no other", async (label, key) => {
      // Every control on the page at once: a protein search of influenza A and B, the United
      // States chosen (it shows State) and the advanced options open.
      failingLists.push(...fluOptionKeys);
      const user = renderFormFromBookmark({
        dataType: "protein",
        virusTypes: ["A", "B"],
        isolationCountry: ["USA"],
        showAdvanced: true,
      });

      const control = screen.getByLabelText(label);
      const alert = document.getElementById(`${control.id}-error`)?.closest<HTMLElement>('[role="alert"]');
      expect(alert, `${label} has no error alert`).toBeTruthy();
      expect(control).toHaveAccessibleDescription(new RegExp(`${key} list failed to load`));
      await user.click(within(alert as HTMLElement).getByRole("button", { name: "Retry" }));

      expect(listRetries[key].retry).toHaveBeenCalledTimes(1);
      for (const other of fluOptionKeys.filter((entry) => entry !== key))
        expect(listRetries[other].retry, `${other} must not be read again by ${label}`).not.toHaveBeenCalled();
    });

    it.each(controls)("%s: shows its own list's running retry, and no other control does", (label, key) => {
      failingLists.push(...fluOptionKeys);
      retryingLists.push(key);
      renderFormFromBookmark({
        dataType: "protein",
        virusTypes: ["A", "B"],
        isolationCountry: ["USA"],
        showAdvanced: true,
      });

      const control = screen.getByLabelText(label);
      const alert = document.getElementById(`${control.id}-error`)?.closest<HTMLElement>('[role="alert"]');
      expect(alert, `${label} has no error alert`).toBeTruthy();
      const busy = within(alert as HTMLElement).getByRole("button", { name: "Retrying…" });
      expect(busy).toBeDisabled();
      expect(busy).toHaveAttribute("aria-busy", "true");
      // One running retry on the page: this control's.
      expect(screen.getAllByRole("button", { name: "Retrying…" })).toEqual([busy]);
    });
  });

  describe("help texts", () => {
    const helps = [
      {
        label: "Host",
        text: "Select up to 5 hosts. If a Host Group is selected, leave Host empty to include all hosts in that group.",
      },
      {
        label: "Country",
        text: "Select up to 5 countries. Leave Country empty to include all countries in the selected continent, or all countries when no continent is selected. Choose United States to show the State field.",
      },
      {
        label: "H Subtype",
        text: "Select up to 5 H subtypes. Selected H values match any one value; H and N filters combine. Full Subtype selections take precedence.",
      },
      {
        label: "N Subtype",
        text: "Select up to 5 N subtypes. Selected N values match any one value; H and N filters combine. Full Subtype selections take precedence.",
      },
      {
        label: "Full Subtype",
        text: "Select up to 5 full subtypes. Return records matching any selected subtype. These selections take precedence over separate H and N filters.",
      },
      {
        label: "Subtype",
        text: "Select up to 5 influenza B subtype values. Return records matching any selected value.",
      },
    ];

    it.each(helps)("$label has an info button that shows its help on keyboard focus", async ({ label, text }) => {
      const user = renderForm();
      await user.click(chip("Virus Type", "Influenza B"));

      const tooltip = { selector: '[data-slot="tooltip-content"]' };
      expect(screen.queryByText(text, tooltip)).not.toBeInTheDocument();

      // Tab stops are all it takes: no hover.
      await tabTo(user, screen.getByRole("button", { name: `${label} help` }));

      expect(await screen.findByText(text, tooltip)).toBeVisible();
    });

    it.each(helps)("$label's control reads its help text too", async ({ label, text }) => {
      const user = renderForm();
      await user.click(chip("Virus Type", "Influenza B"));

      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(text);
    });
  });

  it("gives Accessions a short box", () => {
    renderForm();

    const accessions = screen.getByLabelText("Accessions");
    expect(accessions).toHaveAttribute("data-size", "compact");
    expect(accessions).not.toHaveAttribute("rows");
  });

  it("Reset restores the defaults and clears the preset and the errors", async () => {
    const user = renderForm();

    await user.click(chip("Presets", "H5N1 Avian 2.3.2.1e"));
    await user.click(chip("Data Type", "Protein"));
    await user.click(chip("Virus Type", "Influenza C"));
    await user.click(screen.getByRole("checkbox", { name: "Exclude deprecated" }));
    // The `*` makes Search report an error, which Reset must clear.
    await user.type(screen.getByLabelText("Strain Name"), "A/duck*");
    await user.type(screen.getByLabelText("Accessions"), "CY098641");
    await user.click(searchButton());
    expect(screen.getByRole("alert")).toHaveTextContent("Strain name cannot contain '*' or '?'.");

    await user.click(screen.getByRole("button", { name: "Reset" }));

    expectDefaults();
    expect(screen.getByLabelText("Accessions")).toHaveValue("");
    expect(screen.getByLabelText("Host Group")).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(lastOptionState()).toEqual(expect.objectContaining({ hostGroup: "", h5Clade: "", fullSubtype: [] }));
  });
});
