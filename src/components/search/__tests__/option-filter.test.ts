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
