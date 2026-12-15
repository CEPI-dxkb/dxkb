import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import type { SelectOption } from "@/components/search/option-filter";
import { SearchableSelect } from "@/components/search/searchable-select";

const continents: SelectOption[] = [
  { value: "Africa", count: 1200 },
  { value: "Asia", count: 45210 },
  { value: "Europe", count: 30001 },
  { value: "North America", count: 210000 },
  { value: "Oceania", count: 800 },
  { value: "South America", count: 3100 },
];

interface HarnessProps {
  initial?: string;
  options?: readonly SelectOption[];
  isLoading?: boolean;
  error?: string | null;
  disabled?: boolean;
  anyLabel?: string;
  onChangeSpy?: (next: string) => void;
}

function Harness({
  initial = "",
  options = continents,
  isLoading,
  error,
  disabled,
  anyLabel,
  onChangeSpy,
}: HarnessProps) {
  const [value, setValue] = useState(initial);
  return (
    <div>
      <label htmlFor="continent">Continent</label>
      <SearchableSelect
        id="continent"
        options={options}
        value={value}
        onChange={(next) => {
          onChangeSpy?.(next);
          setValue(next);
        }}
        ariaLabel="Continent"
        isLoading={isLoading}
        error={error}
        disabled={disabled}
        anyLabel={anyLabel}
      />
      <button type="button">After</button>
    </div>
  );
}

function box() {
  return screen.getByRole("combobox", { name: "Continent" });
}

function optionNames() {
  return screen
    .getAllByRole("option")
    .map((option) => option.textContent.replace(/[\d,]+$/, ""));
}

describe("SearchableSelect", () => {
  it("ties the caller's label to the input and shows Any when nothing is chosen", () => {
    render(<Harness />);

    expect(screen.getByLabelText("Continent", { selector: "input" })).toBe(box());
    expect(box()).toHaveValue("");
    expect(box()).toHaveAttribute("placeholder", "Any");
  });

  it("uses its own placeholder for the empty state when given one", () => {
    render(<Harness anyLabel="All continents" />);

    expect(box()).toHaveAttribute("placeholder", "All continents");
  });

  it("lists Any and the options with their counts when clicked", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());

    await waitFor(() => {
      expect(optionNames()).toEqual(["Any", ...continents.map((option) => option.value)]);
    });
    expect(screen.getByRole("option", { name: /North America/ })).toHaveTextContent("210,000");
    // One choice: no check boxes or summary line, unlike ChipMultiSelect.
    expect(screen.getByRole("option", { name: /North America/ })).not.toHaveAttribute("aria-checked");
    expect(screen.queryByText(/selected|Select up to/)).toBeNull();
  });

  it("picks an option and shows it in the box", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} />);

    await user.click(box());
    await user.type(box(), "amer");
    await waitFor(() => {
      expect(optionNames()).toEqual(["North America", "South America"]);
    });
    await user.click(screen.getByRole("option", { name: /South America/ }));

    expect(onChangeSpy).toHaveBeenLastCalledWith("South America");
    expect(box()).toHaveValue("South America");
  });

  it("clears back to Any with the Any option", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial="Asia" onChangeSpy={onChangeSpy} />);
    expect(box()).toHaveValue("Asia");

    await user.click(box());
    await user.click(await screen.findByRole("option", { name: "Any" }));

    expect(onChangeSpy).toHaveBeenLastCalledWith("");
    expect(box()).toHaveValue("");
  });

  it("clears back to Any when the text is deleted and the box is left", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial="Asia" onChangeSpy={onChangeSpy} />);

    await user.clear(box());
    await user.click(screen.getByRole("button", { name: "After" }));

    expect(onChangeSpy).toHaveBeenLastCalledWith("");
    expect(box()).toHaveValue("");
  });

  it("puts the chosen value back when unfinished text is left behind", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial="Asia" onChangeSpy={onChangeSpy} />);

    await user.clear(box());
    await user.type(box(), "Eur");
    // Tab, not a click: the open list hides the rest of the page.
    await user.tab();

    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(box()).toHaveValue("Asia");
  });

  it("replaces the chosen value with what is typed after tabbing in", async () => {
    const user = userEvent.setup();
    render(<Harness initial="Asia" />);

    await user.tab();
    await user.keyboard("Eu");

    expect(box()).toHaveValue("Eu");
    await waitFor(() => {
      expect(optionNames()).toEqual(["Europe"]);
    });
  });

  it("lists a blank value only as Any", async () => {
    const user = userEvent.setup();
    render(<Harness options={[{ value: "", count: 40 }, { value: "Allantoic", count: 5 }]} />);

    await user.click(box());

    await waitFor(() => {
      expect(optionNames()).toEqual(["Any", "Allantoic"]);
    });
  });

  it("keeps a value that is not among the options", () => {
    render(<Harness initial="Antarctica" />);

    expect(box()).toHaveValue("Antarctica");
  });

  it("is navigable from the keyboard without submitting the form", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    const onSubmit = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Harness onChangeSpy={onChangeSpy} />
        <button type="submit">Search</button>
      </form>,
    );

    await user.tab();
    await user.keyboard("{ArrowDown}");
    await screen.findAllByRole("option");
    // Any, Africa, Asia; back up to Africa.
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");

    expect(onChangeSpy).toHaveBeenLastCalledWith("Africa");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.keyboard("{ArrowDown}");
    await screen.findAllByRole("option");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("option")).toBeNull();
    });
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("submits the form on Enter while the list is closed, like a text field", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    const onSubmit = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Harness initial="Asia" onChangeSpy={onChangeSpy} />
        <button type="submit">Search</button>
      </form>,
    );

    await user.tab();
    await user.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChangeSpy).not.toHaveBeenCalled();

    // With the list open, Enter picks the highlighted option and does not submit.
    await user.keyboard("{ArrowDown}");
    await screen.findAllByRole("option");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(onChangeSpy).toHaveBeenLastCalledWith("Africa");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("names its chevron button after the field", () => {
    render(<Harness />);

    expect(screen.getByRole("button", { name: "Show Continent options" })).toBeVisible();
  });

  it("shows at most 100 of thousands of options", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 3000 }, (_, index) => ({
      value: `Source ${String(index).padStart(4, "0")}`,
    }));
    render(<Harness options={many} />);

    await user.click(box());

    await waitFor(() => {
      // Any plus the first 100 sources.
      expect(screen.getAllByRole("option")).toHaveLength(101);
    });
    // Without the word joiner Base UI appends to a live region's first text.
    expect(
      screen.getAllByRole("status").map((status) => status.textContent.replaceAll("\u2060", "")),
    ).toContain(
      "Showing 100 of 3,000 matches. Keep typing to narrow.",
    );

    await user.type(box(), "Source 299");
    await waitFor(() => {
      expect(screen.getAllByRole("option")).toHaveLength(10);
    });
  });

  it("says it is loading and keeps the chosen value", () => {
    render(<Harness options={[]} initial="Asia" isLoading />);

    expect(box()).toHaveValue("Asia");
    expect(box()).toHaveAttribute("placeholder", "Loading…");
  });

  it("shows a list error under the control and stays usable", async () => {
    const user = userEvent.setup();
    render(<Harness options={[]} initial="Asia" error="Could not reach the Data API." />);

    expect(screen.getByText("Could not reach the Data API.")).toBeVisible();
    expect(box()).toHaveAccessibleDescription("Could not reach the Data API.");
    await user.click(box());
    await user.click(await screen.findByRole("option", { name: "Any" }));
    expect(box()).toHaveValue("");
  });

  it("is disabled when `disabled` is set", () => {
    render(<Harness disabled />);

    expect(box()).toBeDisabled();
  });
});
