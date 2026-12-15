import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { ChipMultiSelect } from "@/components/search/chip-multi-select";
import type { SelectOption } from "@/components/search/option-filter";
import { settleBackgroundWork } from "@/test-helpers/settle";

const hosts: SelectOption[] = [
  { value: "Chicken", count: 120345 },
  { value: "Duck", count: 5120 },
  { value: "Human", count: 98000 },
  { value: "Mallard", count: 4410 },
  { value: "Swine", count: 7001 },
  { value: "Turkey", count: 900 },
  { value: "Muscovy duck", count: 12 },
];

interface HarnessProps {
  initial?: string[];
  options?: readonly SelectOption[];
  max?: number;
  helpText?: string;
  isLoading?: boolean;
  error?: string | null;
  disabled?: boolean;
  /** Applies each change this many milliseconds late, like a parent that commits through a timer. */
  delayMs?: number;
  onChangeSpy?: (next: string[]) => void;
}

function Harness({
  initial = [],
  options = hosts,
  max,
  helpText,
  isLoading,
  error,
  disabled,
  delayMs,
  onChangeSpy,
}: HarnessProps) {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <div>
      <label htmlFor="host">Host</label>
      <ChipMultiSelect
        id="host"
        options={options}
        value={value}
        onChange={(next) => {
          onChangeSpy?.(next);
          if (delayMs === undefined) setValue(next);
          else
            setTimeout(() => {
              setValue(next);
            }, delayMs);
        }}
        max={max}
        placeholder="Add up to 5 hosts"
        ariaLabel="Host (select up to 5)"
        helpText={helpText}
        isLoading={isLoading}
        error={error}
        disabled={disabled}
      />
      <button type="button">After</button>
    </div>
  );
}

function box() {
  return screen.getByRole("combobox", { name: "Host (select up to 5)" });
}

function chipNames() {
  return screen
    .queryAllByRole("button", { name: /^Remove / })
    .map((chip) => chip.getAttribute("aria-label"));
}

/**
 * The text of every live status region (Base UI's list parts are status
 * regions too), without the invisible word joiner Base UI appends for 200 ms
 * so a screen reader notices a region's first text.
 */
function statusTexts() {
  return screen
    .getAllByRole("status")
    .map((status) => status.textContent.replaceAll("\u2060", ""));
}

/** A parent that never applies a change itself; the buttons set the value from outside, like a restored bookmark. */
function ExternalValueHarness() {
  const [value, setValue] = useState(["Duck", "Human", "Swine"]);
  return (
    <div>
      <label htmlFor="host">Host</label>
      <ChipMultiSelect
        id="host"
        options={hosts}
        value={value}
        onChange={() => undefined}
        ariaLabel="Host (select up to 5)"
      />
      <button
        type="button"
        onClick={() => {
          setValue(["Duck"]);
        }}
      >
        Set one
      </button>
      <button
        type="button"
        onClick={() => {
          setValue(["Duck", "Human"]);
        }}
      >
        Set two
      </button>
    </div>
  );
}

function optionTexts() {
  return screen.getAllByRole("option").map((option) => option.textContent);
}

async function pick(user: ReturnType<typeof userEvent.setup>, name: RegExp | string) {
  await user.click(box());
  await user.click(await screen.findByRole("option", { name }));
}

describe("ChipMultiSelect", () => {
  it("ties the caller's label to the input with htmlFor", () => {
    render(<Harness />);

    expect(screen.getByLabelText("Host", { selector: "input" })).toBe(box());
    expect(box()).toHaveAttribute("id", "host");
  });

  it("describes the input with the help text", () => {
    render(<Harness helpText="Select up to 5 hosts." />);

    expect(box()).toHaveAccessibleDescription("Select up to 5 hosts.");
  });

  it("lists the options with their counts when the box is clicked", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());

    await waitFor(() => {
      expect(screen.getAllByRole("option")).toHaveLength(hosts.length);
    });
    expect(screen.getByRole("option", { name: /Chicken/ })).toHaveTextContent("120,345");
  });

  it("appends a chip when an option is picked and clears the text box", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} />);

    await user.click(box());
    await user.type(box(), "duc");
    await user.click(await screen.findByRole("option", { name: /^Duck/ }));

    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
    expect(box()).toHaveValue("");
    await waitFor(() => {
      expect(screen.queryByRole("option")).toBeNull();
    });
    expect(chipNames()).toEqual(["Remove Duck"]);

    await pick(user, /^Human/);
    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck", "Human"]);
  });

  it("narrows the list by what is typed, starting matches first", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());
    await user.type(box(), "duck");

    await waitFor(() => {
      expect(optionTexts().map((text) => text.replace(/[\d,]+$/, ""))).toEqual([
        "Duck",
        "Muscovy duck",
      ]);
    });
  });

  it("leaves already selected values out of the list, so a duplicate cannot be picked", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial={["Duck"]} onChangeSpy={onChangeSpy} />);

    await user.click(box());
    await user.type(box(), "duck");

    await waitFor(() => {
      expect(screen.getAllByRole("option")).toHaveLength(1);
    });
    expect(screen.getByRole("option", { name: /Muscovy duck/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /^Duck/ })).toBeNull();
  });

  it("removes a chip when it is pressed and returns focus to the text box", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial={["Duck", "Human", "Swine"]} onChangeSpy={onChangeSpy} />);

    await user.click(screen.getByRole("button", { name: "Remove Human" }));

    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck", "Swine"]);
    expect(chipNames()).toEqual(["Remove Duck", "Remove Swine"]);
    await waitFor(() => {
      expect(box()).toHaveFocus();
    });
  });

  it("removes the last chip on Backspace in an empty text box, but not while text is typed", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial={["Duck", "Human"]} onChangeSpy={onChangeSpy} />);

    await user.click(box());
    await user.keyboard("{Escape}");
    await user.keyboard("{Backspace}");

    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
    expect(box()).toHaveFocus();

    await user.type(box(), "ab");
    await user.keyboard("{Backspace}");
    expect(box()).toHaveValue("a");
    expect(onChangeSpy).toHaveBeenCalledTimes(1);
  });

  it("disables the text box at the maximum, says so, and enables it again when a chip is removed", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard"]} />);

    expect(screen.queryByText(/Maximum 5 selected/)).toBeNull();
    await pick(user, /^Swine/);

    expect(box()).toBeDisabled();
    expect(statusTexts()).toContain("Maximum 5 selected. Remove one to add another.");
    // Focus moves to the last chip rather than being lost with the disabled box.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Remove Swine" })).toHaveFocus();
    });

    await user.click(screen.getByRole("button", { name: "Remove Duck" }));

    expect(box()).toBeEnabled();
    await waitFor(() => {
      expect(box()).toHaveFocus();
    });
    expect(screen.queryByText(/Maximum 5 selected/)).toBeNull();
  });

  it("uses the `max` it is given in the limit and the message", () => {
    render(<Harness initial={["Duck", "Human"]} max={2} />);

    expect(box()).toBeDisabled();
    expect(statusTexts()).toContain("Maximum 2 selected. Remove one to add another.");
  });

  it("does not list an empty value", async () => {
    const user = userEvent.setup();
    render(<Harness options={[{ value: "", count: 40 }, { value: "Duck", count: 5 }]} />);

    await user.click(box());

    await waitFor(() => {
      expect(optionTexts()).toEqual(["Duck5"]);
    });
  });

  it("keeps values that are not among the options", () => {
    render(<Harness initial={["Penguin", "Duck"]} />);

    expect(chipNames()).toEqual(["Remove Penguin", "Remove Duck"]);
  });

  it("shows a chip by its option's label", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    const subtypes: SelectOption[] = [
      { value: "1", label: "H1" },
      { value: "5", label: "H5" },
    ];
    render(<Harness options={subtypes} initial={["1"]} onChangeSpy={onChangeSpy} />);

    expect(chipNames()).toEqual(["Remove H1"]);
    await pick(user, "H5");
    expect(onChangeSpy).toHaveBeenLastCalledWith(["1", "5"]);
    expect(chipNames()).toEqual(["Remove H1", "Remove H5"]);
  });

  it("shows a list error under the control and stays usable", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(
      <Harness
        options={[]}
        initial={["Duck"]}
        error="The Data API did not respond within 30 seconds."
        onChangeSpy={onChangeSpy}
      />,
    );

    expect(screen.getByText("The Data API did not respond within 30 seconds.")).toBeVisible();
    expect(box()).toHaveAccessibleDescription(
      "The Data API did not respond within 30 seconds.",
    );
    expect(box()).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Remove Duck" }));
    expect(onChangeSpy).toHaveBeenLastCalledWith([]);
  });

  it("says it is loading and keeps the values already chosen", async () => {
    const user = userEvent.setup();
    render(<Harness options={[]} initial={["Duck"]} isLoading />);

    expect(box()).toHaveAttribute("placeholder", "Loading…");
    expect(chipNames()).toEqual(["Remove Duck"]);

    await user.click(box());
    expect(await screen.findByText("Loading…", { selector: "p" })).toBeVisible();
  });

  it("says when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());
    await user.type(box(), "zebra");

    expect(await screen.findByText("No matches for “zebra”.")).toBeVisible();
  });

  it("is navigable from the keyboard: arrows move, Enter picks, Escape closes, Tab leaves", async () => {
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
    expect(box()).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    await screen.findAllByRole("option");
    // Chicken, Duck, Human; back up to Duck.
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");

    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
    expect(onSubmit).not.toHaveBeenCalled();

    await user.keyboard("{ArrowDown}");
    await screen.findAllByRole("option");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("option")).toBeNull();
    });
    expect(box()).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "Remove Duck" })).toHaveFocus();
  });

  it("submits the form on Enter while the list is closed, like a text field", async () => {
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
    await user.keyboard("{Enter}");

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChangeSpy).not.toHaveBeenCalled();
  });

  it("keeps Enter in an open list even with nothing highlighted", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Harness />
        <button type="submit">Search</button>
      </form>,
    );

    await user.click(box());
    await screen.findAllByRole("option");
    await user.keyboard("{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("takes the chips out of the tab order while the list is open, and Tab still reaches them", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Duck"]} />);
    const chip = screen.getByRole("button", { name: "Remove Duck" });
    expect(chip).not.toHaveAttribute("tabindex");

    await user.click(box());
    await screen.findAllByRole("option");
    // Base UI hides the rest of the page from assistive tech while the list is open.
    expect(screen.getByRole("button", { name: "Remove Duck", hidden: true })).toHaveAttribute(
      "tabindex",
      "-1",
    );

    await user.tab();

    expect(screen.getByRole("button", { name: "Remove Duck" })).toHaveFocus();
  });

  it("names its chevron button after the field", () => {
    render(<Harness />);

    expect(screen.getByRole("button", { name: "Show Host (select up to 5) options" })).toBeVisible();
  });

  it("shows a repeated value once, without a duplicate key", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<Harness initial={["Duck", "Human", "Duck"]} />);

    expect(chipNames()).toEqual(["Remove Duck", "Remove Human"]);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("moves focus only once a parent that applies changes late has applied them", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} delayMs={50} />);

    await user.click(screen.getByRole("button", { name: "Remove Duck" }));

    // Still at the maximum until the parent applies the removal.
    expect(box()).toBeDisabled();
    await waitFor(() => {
      expect(box()).toBeEnabled();
    });
    await waitFor(() => {
      expect(box()).toHaveFocus();
    });

    await user.click(box());
    await user.click(await screen.findByRole("option", { name: /^Turkey/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Remove Turkey" })).toHaveFocus();
    });
  });

  it("drops a focus request the parent never applied once the value has moved on", async () => {
    const user = userEvent.setup();
    render(<ExternalValueHarness />);

    // The removal leaves two values, but the parent keeps three.
    await user.click(screen.getByRole("button", { name: "Remove Swine" }));
    expect(chipNames()).toHaveLength(3);
    // Someone else sets one value, then two: the two the request was waiting for.
    await user.click(screen.getByRole("button", { name: "Set one" }));
    await user.click(screen.getByRole("button", { name: "Set two" }));
    await settleBackgroundWork();

    expect(chipNames()).toEqual(["Remove Duck", "Remove Human"]);
    expect(screen.getByRole("button", { name: "Set two" })).toHaveFocus();
  });

  it("renders at most 100 of thousands of options and narrows as the user types", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 3000 }, (_, index) => ({
      value: `Source ${String(index).padStart(4, "0")}`,
    }));
    render(<Harness options={many} />);

    await user.click(box());

    await waitFor(() => {
      expect(screen.getAllByRole("option")).toHaveLength(100);
    });
    const listbox = screen.getByRole("listbox");
    expect(within(listbox).getAllByRole("option")).toHaveLength(100);
    expect(statusTexts()).toContain("Showing 100 of 3,000 matches. Keep typing to narrow.");

    await user.type(box(), "Source 2");

    await waitFor(() => {
      expect(statusTexts()).toContain("Showing 100 of 1,000 matches. Keep typing to narrow.");
    });
    expect(screen.getAllByRole("option")).toHaveLength(100);

    // Exactly 100 matches: all of them are shown, so there is nothing to say.
    await user.type(box(), "9");
    await waitFor(() => {
      expect(screen.queryByText(/Keep typing to narrow/)).toBeNull();
    });
    expect(screen.getAllByRole("option")).toHaveLength(100);

    await user.type(box(), "9");
    await waitFor(() => {
      expect(optionTexts()).toEqual(
        Array.from({ length: 10 }, (_, index) => `Source 299${String(index)}`),
      );
    });
  });

  it("is fully disabled when `disabled` is set", () => {
    render(<Harness initial={["Duck"]} disabled />);

    expect(box()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Duck" })).toBeDisabled();
  });
});
