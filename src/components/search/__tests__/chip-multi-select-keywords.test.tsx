import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { ChipMultiSelect } from "@/components/search/chip-multi-select";
import type { SelectOption } from "@/components/search/option-filter";

/** The shape of the Influenza Search country list: the US is stored as "USA" and found as "United States". */
const countries: SelectOption[] = [
  { value: "Canada", count: 11_183 },
  { value: "United Arab Emirates", count: 52 },
  { value: "United Kingdom", count: 3_001 },
  { value: "USA", label: "United States", count: 218_100, keywords: ["USA", "US", "America"] },
  { value: "Uruguay", count: 20 },
];

function Harness({
  initial = [],
  onChangeSpy,
}: {
  initial?: string[];
  onChangeSpy?: (next: string[]) => void;
}) {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <div>
      <label htmlFor="country">Country</label>
      <ChipMultiSelect
        id="country"
        options={countries}
        value={value}
        onChange={(next) => {
          onChangeSpy?.(next);
          setValue(next);
        }}
        placeholder="Add up to 5 countries"
        ariaLabel="Country (select up to 5)"
      />
    </div>
  );
}

function box() {
  return screen.getByRole("combobox", { name: "Country (select up to 5)" });
}

function optionNames() {
  return screen.queryAllByRole("option").map((option) => option.textContent);
}

function chipNames() {
  return screen
    .queryAllByRole("button", { name: /^Remove / })
    .map((chip) => chip.getAttribute("aria-label"));
}

describe("ChipMultiSelect option keywords", () => {
  it("lists United States among the countries typing 'united' finds", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(box(), "united");

    expect(optionNames()).toEqual([
      "United Arab Emirates52",
      "United Kingdom3,001",
      "United States218,100",
    ]);
  });

  it("selecting United States stores the value USA and shows a United States chip", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChangeSpy={onChange} />);

    await user.type(box(), "united");
    await user.click(await screen.findByRole("option", { name: /^United States/ }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(["USA"]);
    // The list stays open, so Base UI hides the chips from assistive tech.
    expect(
      screen.getAllByRole("button", { name: /^Remove /, hidden: true }).map((chip) => chip.getAttribute("aria-label")),
    ).toEqual(["Remove United States"]);
    expect(screen.queryByRole("button", { name: "Remove USA", hidden: true })).not.toBeInTheDocument();
    // The typed text stays, and United States is shown checked in its place among the matches.
    expect(box()).toHaveValue("united");
    expect(optionNames()).toEqual([
      "United Arab Emirates52",
      "United Kingdom3,001",
      "United States218,100",
    ]);
    expect(screen.getByRole("option", { name: /^United States/ })).toHaveAttribute("aria-checked", "true");
  });

  it.each([["usa"], ["US"], ["america"], ["united states"]])(
    "finds United States by typing %j",
    async (query) => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.type(box(), query);

      expect(optionNames()).toContain("United States218,100");
    },
  );

  it("lists only United States for 'usa', which no country name contains", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(box(), "usa");

    expect(optionNames()).toEqual(["United States218,100"]);
  });

  it("shows a restored USA as a United States chip, and a value the list lacks as it is", () => {
    render(<Harness initial={["USA", "Atlantis"]} />);

    expect(chipNames()).toEqual(["Remove United States", "Remove Atlantis"]);
  });

  it("keeps a chosen United States listed when the query is a keyword", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["USA"]} />);

    await user.type(box(), "usa");

    expect(optionNames()).toEqual(["United States218,100"]);
    expect(screen.getByRole("option", { name: /^United States/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it.each([["us"], ["america"]])(
    "lists a chosen United States, checked, for the keyword %j, which ranks it first",
    async (query) => {
      const user = userEvent.setup();
      render(<Harness initial={["USA"]} />);

      await user.type(box(), query);

      const names = optionNames();
      expect(names[0]).toBe("United States218,100");
      expect(names.filter((name) => name.startsWith("United States"))).toHaveLength(1);
      expect(screen.getByRole("option", { name: /^United States/ })).toHaveAttribute("aria-checked", "true");
    },
  );

  it("does not list a chosen United States for a query that matches neither its label nor a keyword", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["USA"]} />);

    await user.type(box(), "canada");

    expect(optionNames()).toEqual(["Canada11,183"]);
  });

  it("lists a chosen United States, checked, in its place while the query still names it", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["USA"]} />);

    await user.type(box(), "united");

    // In its place among the matches, checked, and not offered twice.
    expect(optionNames()).toEqual([
      "United Arab Emirates52",
      "United Kingdom3,001",
      "United States218,100",
    ]);
    expect(screen.getByRole("option", { name: /^United States/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});
