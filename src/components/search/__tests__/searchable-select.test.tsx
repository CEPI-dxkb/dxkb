import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  describe("Load more", () => {
    const many = Array.from({ length: 3000 }, (_, index) => ({
      value: `Source ${String(index).padStart(4, "0")}`,
    }));

    /** The text of every live status region, without the word joiner Base UI appends to a region's first text. */
    function statusTexts() {
      return screen
        .getAllByRole("status")
        .map((status) => status.textContent.replaceAll("\u2060", ""));
    }

    function loadMore(remaining: string) {
      return screen.queryByRole("option", { name: `Load more, ${remaining} remaining` });
    }

    it("shows at most 100 of thousands of options, then a Load more entry with how many are left", async () => {
      const user = userEvent.setup();
      render(<Harness options={many} />);

      await user.click(box());

      await waitFor(() => {
        // Any, the first 100 sources and "Load more".
        expect(screen.getAllByRole("option")).toHaveLength(102);
      });
      // The row shows "Load more 2,900 more" but is named without saying "more" twice.
      expect(screen.getAllByRole("option").at(-1)).toHaveTextContent("Load more 2,900 more");
      expect(screen.getAllByRole("option").at(-1)).toHaveAccessibleName("Load more, 2,900 remaining");
      expect(loadMore("2,900")).toBeVisible();
      expect(statusTexts().join(" ")).not.toContain("Showing");

      await user.type(box(), "Source 299");
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(10);
      });
      expect(screen.queryByRole("option", { name: /^Load more/ })).toBeNull();
    });

    it("offers no Load more when every match is shown", async () => {
      const user = userEvent.setup();
      render(<Harness options={many.slice(0, 100)} />);

      await user.click(box());

      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
      expect(screen.queryByRole("option", { name: /^Load more/ })).toBeNull();
    });

    it("renders the next 100 when pressed, keeping the list open, the choice and the typed text", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      // "Source 1" matches Source 1000 to Source 1999.
      render(<Harness options={many} initial="Source 0005" onChangeSpy={onChangeSpy} />);

      await user.click(box());
      // The box shows the chosen option; typing replaces it.
      await user.keyboard("Source 1");
      await waitFor(() => {
        expect(loadMore("900")).toBeVisible();
      });
      expect(screen.getAllByRole("option")).toHaveLength(101);

      await user.click(loadMore("900") as HTMLElement);

      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });
      expect(loadMore("800")).toBeVisible();
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveValue("Source 1");
      expect(box()).toHaveFocus();
      expect(onChangeSpy).not.toHaveBeenCalled();
      // The new options come after the ones already shown.
      const names = screen.getAllByRole("option").map((option) => option.textContent);
      expect(names[99]).toBe("Source 1099");
      expect(names[100]).toBe("Source 1100");
      expect(names[199]).toBe("Source 1199");
      expect(statusTexts()).toContain("Showing 200 of 1,000 matches.");
    });

    it("chooses nothing when a press that began on another option ends on it", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness options={many} initial="Source 0005" onChangeSpy={onChangeSpy} />);

      await user.click(box());
      const entry = await screen.findByRole("option", { name: /^Load more/ });
      // Hovering highlights it, as it does while a press is dragged over it.
      await user.hover(entry);
      fireEvent.mouseUp(entry, { button: 0 });

      expect(onChangeSpy).not.toHaveBeenCalled();
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveValue("Source 0005");
      expect(screen.getAllByRole("option")).toHaveLength(102);
    });

    it("drops the entry once the last page is shown", async () => {
      const user = userEvent.setup();
      render(<Harness options={many.slice(0, 250)} />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: "Load more, 150 remaining" }));
      await user.click(await screen.findByRole("option", { name: "Load more, 50 remaining" }));

      await waitFor(() => {
        // Any and all 250 sources.
        expect(screen.getAllByRole("option")).toHaveLength(251);
      });
      expect(screen.queryByRole("option", { name: /^Load more/ })).toBeNull();
    });

    it("is reached with the arrow keys and pressed with Enter, which keeps the focus in the box", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness options={many} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(102);
      });
      // ArrowUp from the box wraps to the last entry.
      await user.keyboard("{ArrowUp}");
      expect(screen.getByRole("option", { name: /^Load more/ })).toHaveAttribute(
        "data-highlighted",
      );
      expect(box()).toHaveFocus();

      await user.keyboard("{Enter}");

      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(202);
      });
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveValue("");
      expect(box()).toHaveFocus();
      expect(onChangeSpy).not.toHaveBeenCalled();
      // The highlight stays where Load more was: on the first option it added.
      expect(screen.getAllByRole("option")[101]).toHaveAttribute("data-highlighted");
      expect(screen.getAllByRole("option")[101]).toHaveTextContent("Source 0100");
    });

    it("starts again from the first page after a new query and after the list is closed", async () => {
      const user = userEvent.setup();
      render(<Harness options={many} />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: /^Load more/ }));
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(202);
      });

      // Typing narrows, and emptying the box brings the whole list back at one page.
      await user.type(box(), "Source 2");
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
      await user.clear(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(102);
      });

      await user.click(screen.getByRole("option", { name: /^Load more/ }));
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(202);
      });
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });

      await user.click(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(102);
      });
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
