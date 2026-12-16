import {
  filterOptions,
  optionLabel,
  type SelectOption,
} from "@/components/search/option-filter";

function options(...values: string[]): SelectOption[] {
  return values.map((value) => ({ value }));
}

function shownValues(result: { shown: readonly SelectOption[] }) {
  return result.shown.map((option) => option.value);
}

describe("optionLabel", () => {
  it("is the label when there is one, else the value", () => {
    expect(optionLabel({ value: "5", label: "H5" })).toBe("H5");
    expect(optionLabel({ value: "Human" })).toBe("Human");
  });
});

describe("filterOptions", () => {
  it("returns every option, in order, for an empty or blank query", () => {
    const list = options("Duck", "Chicken", "Human");

    expect(shownValues(filterOptions(list, "", 100))).toEqual(["Duck", "Chicken", "Human"]);
    expect(shownValues(filterOptions(list, "   ", 100))).toEqual(["Duck", "Chicken", "Human"]);
    expect(filterOptions(list, "", 100).total).toBe(3);
  });

  it("matches anywhere in the text, ignoring case and surrounding spaces", () => {
    const list = options("Mallard", "Duck", "Muscovy duck", "Chicken");

    expect(shownValues(filterOptions(list, "  DUCK ", 100))).toEqual(["Duck", "Muscovy duck"]);
  });

  it("puts the options that start with the query first and keeps each group in list order", () => {
    const list = options("Muscovy duck", "Duck", "Wood duck", "Duckling", "Chicken");

    expect(shownValues(filterOptions(list, "duck", 100))).toEqual([
      "Duck",
      "Duckling",
      "Muscovy duck",
      "Wood duck",
    ]);
  });

  it("matches the label, not the stored value", () => {
    const list: SelectOption[] = [
      { value: "1", label: "H1" },
      { value: "5", label: "H5" },
      { value: "15", label: "H15" },
    ];

    expect(shownValues(filterOptions(list, "h1", 100))).toEqual(["1", "15"]);
    expect(shownValues(filterOptions(list, "5", 100))).toEqual(["5", "15"]);
  });

  describe("with keywords", () => {
    const countries: SelectOption[] = [
      { value: "United Arab Emirates" },
      { value: "United Kingdom" },
      { value: "USA", label: "United States", keywords: ["USA", "US", "America"] },
      { value: "Uruguay" },
      { value: "Russia" },
    ];

    it("finds an option by a keyword, ignoring case and surrounding spaces", () => {
      expect(shownValues(filterOptions(countries, " usa ", 100))).toEqual(["USA"]);
      expect(shownValues(filterOptions(countries, "AMERICA", 100))).toEqual(["USA"]);
      expect(shownValues(filterOptions(countries, "ameri", 100))).toEqual(["USA"]);
    });

    it("still finds an option by its label, and not by its stored value alone", () => {
      expect(shownValues(filterOptions(countries, "united", 100))).toEqual([
        "United Arab Emirates",
        "United Kingdom",
        "USA",
      ]);
      expect(shownValues(filterOptions(countries, "united states", 100))).toEqual(["USA"]);
      // "USA" is the value; it is found because it is also a keyword, so an option without it would not be.
      expect(shownValues(filterOptions([{ value: "USA", label: "United States" }], "usa", 100))).toEqual([]);
    });

    it("ranks a label that starts with the query first, then a keyword that starts with it, then the rest in list order", () => {
      const list: SelectOption[] = [
        { value: "Muscovy duck" },
        { value: "swan", label: "Swan", keywords: ["duck relative"] },
        { value: "Duck" },
        { value: "teal", keywords: ["wild duck"] },
        { value: "Wood duck" },
        { value: "goose", keywords: ["Duckling"] },
      ];

      expect(shownValues(filterOptions(list, "duck", 100))).toEqual([
        // The label starts with it.
        "Duck",
        // A keyword starts with it.
        "swan",
        "goose",
        // The label or a keyword only contains it.
        "Muscovy duck",
        "teal",
        "Wood duck",
      ]);
    });

    it("lists the United States before the labels that merely contain the query, for 'us' and 'usa'", () => {
      expect(shownValues(filterOptions(countries, "us", 100))).toEqual(["USA", "Russia"]);
      expect(shownValues(filterOptions(countries, "usa", 100))).toEqual(["USA"]);
      // A label that starts with the query still comes first.
      expect(
        shownValues(filterOptions([...countries, { value: "Uskudar" }], "us", 100)),
      ).toEqual(["Uskudar", "USA", "Russia"]);
    });

    it("counts a keyword match in `total` and in the cap", () => {
      const list: SelectOption[] = [
        { value: "a1", keywords: ["alias"] },
        { value: "a2", keywords: ["alias"] },
        { value: "alias-label" },
        { value: "b" },
      ];

      const capped = filterOptions(list, "alias", 2);

      expect(capped.total).toBe(3);
      expect(shownValues(capped)).toEqual(["alias-label", "a1"]);
    });

    it("lists an option once when its label and a keyword both match", () => {
      const list: SelectOption[] = [{ value: "USA", label: "United States", keywords: ["United", "US"] }];

      expect(filterOptions(list, "united", 100)).toEqual({ shown: list, total: 1 });
    });

    it("keeps an empty or blank query listing everything, keywords or not", () => {
      expect(shownValues(filterOptions(countries, "", 100))).toHaveLength(5);
      expect(filterOptions(countries, "  ", 100).total).toBe(5);
    });

    it("ignores an empty keyword list and keeps the other fields of the option it returns", () => {
      const option: SelectOption = { value: "x", label: "X", count: 4, keywords: [] };

      expect(filterOptions([option], "y", 100)).toEqual({ shown: [], total: 0 });
      expect(filterOptions([option], "x", 100).shown[0]).toBe(option);
    });
  });

  it("shows at most `cap` options and reports how many matched in all", () => {
    const list = Array.from({ length: 3000 }, (_, index) => ({ value: `Host ${String(index)}` }));

    const all = filterOptions(list, "", 100);
    expect(all.shown).toHaveLength(100);
    expect(all.total).toBe(3000);

    const narrowed = filterOptions(list, "host 29", 100);
    // "Host 29" and "Host 290".."Host 299" and "Host 2900".."Host 2999".
    expect(narrowed.total).toBe(111);
    expect(narrowed.shown).toHaveLength(100);
    expect(narrowed.shown[0]).toEqual({ value: "Host 29" });
  });

  it("reports no matches as an empty list", () => {
    expect(filterOptions(options("Duck"), "swine", 100)).toEqual({ shown: [], total: 0 });
  });
});
