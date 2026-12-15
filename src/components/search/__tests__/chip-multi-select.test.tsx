import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { ChipMultiSelect, fitChipCount } from "@/components/search/chip-multi-select";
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
  /** Holds each change until the test releases it, like a parent that commits later. */
  gate?: ChangeGate;
  onRetry?: () => void;
  retrying?: boolean;
  onChangeSpy?: (next: string[]) => void;
}

/** What a parent that applies changes late holds them in; `release` applies every change held so far. */
function createChangeGate() {
  const held: (() => void)[] = [];
  return {
    hold: (apply: () => void) => {
      held.push(apply);
    },
    release: () => {
      act(() => {
        for (const apply of held.splice(0)) apply();
      });
    },
  };
}
type ChangeGate = ReturnType<typeof createChangeGate>;

function Harness({
  initial = [],
  options = hosts,
  max,
  helpText,
  isLoading,
  error,
  disabled,
  gate,
  onRetry,
  retrying,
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
          if (gate === undefined) setValue(next);
          else
            gate.hold(() => {
              setValue(next);
            });
        }}
        max={max}
        placeholder="Add up to 5 hosts"
        ariaLabel="Host (select up to 5)"
        helpText={helpText}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
        retrying={retrying}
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

/** The chips' names while the list is open, when Base UI hides everything outside it from assistive tech. */
function chipNamesBehindList() {
  return screen
    .queryAllByRole("button", { name: /^Remove /, hidden: true })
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

/**
 * jsdom has no animations, so a closing list unmounts at once. This gives
 * every element an exit animation, from `start()` until `finish()`, so the
 * list stays drawn while it "fades out". `restore()` removes it.
 */
function holdExitAnimation() {
  let animating = false;
  let resolveFinished: () => void = () => undefined;
  const animation = {
    finished: new Promise<void>((resolve) => {
      resolveFinished = resolve;
    }),
    effect: { getTiming: () => ({ duration: 100, iterations: 1 }) },
  };
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => (animating ? [animation] : []),
  });
  return {
    start: () => {
      animating = true;
    },
    finish: async () => {
      animating = false;
      await act(async () => {
        resolveFinished();
        await animation.finished;
      });
    },
    restore: () => {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
    },
  };
}

/** Where the text box's selection starts and ends. */
function textSelection() {
  const input = box();
  return input instanceof HTMLInputElement ? [input.selectionStart, input.selectionEnd] : null;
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

  it("appends a chip when an option is picked, and keeps the typed text, selected", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} />);

    await user.click(box());
    await user.type(box(), "duc");
    await user.click(await screen.findByRole("option", { name: /^Duck/ }));

    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
    // The list stays open on the same matches, the picked one checked in its place.
    expect(box()).toHaveAttribute("aria-expanded", "true");
    expect(box()).toHaveFocus();
    expect(chipNamesBehindList()).toEqual(["Remove Duck"]);
    expect(optionTexts()).toEqual(["Duck5,120", "Muscovy duck12"]);
    expect(
      screen.getAllByRole("option", { checked: true }).map((option) => option.textContent),
    ).toEqual(["Duck5,120"]);
    // The typed text stays, selected, so the next character typed replaces it.
    expect(box()).toHaveValue("duc");
    await waitFor(() => {
      expect(textSelection()).toEqual([0, 3]);
    });

    // A second option is found and pressed in the same visit.
    await user.keyboard("hum");
    expect(box()).toHaveValue("hum");
    await user.click(screen.getByRole("option", { name: /^Human/ }));
    expect(onChangeSpy).toHaveBeenCalledTimes(2);
    expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck", "Human"]);
    expect(chipNamesBehindList()).toEqual(["Remove Duck", "Remove Human"]);
    expect(box()).toHaveAttribute("aria-expanded", "true");
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue("hum");
    expect(
      screen.getAllByRole("option", { checked: true }).map((option) => option.textContent),
    ).toEqual(["Human98,000"]);
  });

  it("does not select text typed after a pick before the next frame", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await user.type(box(), "duc");
    // Holds the frames back, so the typing below lands before the selection would.
    const frames: FrameRequestCallback[] = [];
    const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });

    await user.keyboard("{ArrowDown}{Enter}k");
    requestFrame.mockRestore();
    for (const callback of frames) callback(performance.now());

    expect(box()).toHaveValue("duck");
    expect(textSelection()).toEqual([4, 4]);
  });

  it("leaves the focus in another field the user moved to before the next frame", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await user.type(box(), "duc");
    // Holds the frames back, so the focus moves before the pick's frame runs.
    const frames: FrameRequestCallback[] = [];
    const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });

    await user.keyboard("{ArrowDown}{Enter}");
    // By text: the button is hidden from assistive tech while the list is open.
    const after = screen.getByText("After");
    act(() => {
      after.focus();
    });
    requestFrame.mockRestore();
    act(() => {
      for (const callback of frames) callback(performance.now());
    });

    expect(after).toHaveFocus();
    expect(chipNames()).toEqual(["Remove Duck"]);
  });

  describe("clears the typed text when the list closes, since text alone is never a value", () => {
    it("after a typed pick, on Escape: the box empties and the chips stay", async () => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.click(box());
      await user.type(box(), "duc");
      await user.keyboard("{ArrowDown}{Enter}");
      expect(box()).toHaveValue("duc");

      await user.keyboard("{Escape}");

      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });
      expect(box()).toHaveValue("");
      expect(box()).toHaveFocus();
      expect(chipNames()).toEqual(["Remove Duck"]);
    });

    it("fades out with the rows it showed, not the whole list, though the box empties at once", async () => {
      const user = userEvent.setup();
      const exit = holdExitAnimation();
      try {
        render(<Harness />);
        await user.click(box());
        await user.type(box(), "duck");
        expect(optionTexts()).toEqual(["Duck5,120", "Muscovy duck12"]);

        exit.start();
        await user.keyboard("{Escape}");

        expect(box()).toHaveValue("");
        expect(box()).toHaveAttribute("aria-expanded", "false");
        // Still drawn while it fades out, with the matches it had.
        expect(
          screen.getAllByRole("option", { hidden: true }).map((option) => option.textContent),
        ).toEqual(["Duck5,120", "Muscovy duck12"]);

        // Opened again before the fade ends: every row, not the two kept for the fade.
        await user.keyboard("{ArrowDown}");
        await waitFor(() => {
          expect(screen.getAllByRole("option")).toHaveLength(hosts.length);
        });
        expect(box()).toHaveAttribute("aria-expanded", "true");

        // Closed again, and this time the fade ends: the next opening lists everything too.
        await user.keyboard("{Escape}");
        await exit.finish();
        await waitFor(() => {
          expect(screen.queryByRole("listbox", { hidden: true })).toBeNull();
        });
        await user.keyboard("{ArrowDown}");
        await waitFor(() => {
          expect(screen.getAllByRole("option")).toHaveLength(hosts.length);
        });
      } finally {
        exit.restore();
      }
    });

    it("fades out with the pages it showed, and opens again on the first", async () => {
      const user = userEvent.setup();
      const many = Array.from({ length: 300 }, (_, index) => ({ value: `Source ${String(index).padStart(4, "0")}` }));
      const exit = holdExitAnimation();
      try {
        render(<Harness options={many} />);
        await user.click(box());
        await user.click(await screen.findByRole("option", { name: /^Load more/ }));
        await waitFor(() => {
          expect(screen.getAllByRole("option")).toHaveLength(201);
        });

        exit.start();
        await user.keyboard("{Escape}");
        expect(screen.getAllByRole("option", { hidden: true })).toHaveLength(201);

        // Opened again before the fade ends: the first page, not the two pages kept for the fade.
        await user.keyboard("{ArrowDown}");
        await waitFor(() => {
          expect(screen.getAllByRole("option")).toHaveLength(101);
        });

        await user.keyboard("{Escape}");
        await exit.finish();
        await waitFor(() => {
          expect(screen.queryByRole("listbox", { hidden: true })).toBeNull();
        });
        await user.keyboard("{ArrowDown}");
        await waitFor(() => {
          expect(screen.getAllByRole("option")).toHaveLength(101);
        });
      } finally {
        exit.restore();
      }
    });

    it("with nothing picked, on Tab", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await user.type(box(), "duc");
      await user.tab();

      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
      expect(box()).toHaveValue("");
      expect(onChangeSpy).not.toHaveBeenCalled();
    });
  });

  it("clears the selected text, not a chip, on Backspace after a typed pick", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness onChangeSpy={onChangeSpy} />);

    await user.click(box());
    await user.type(box(), "duc");
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => {
      expect(textSelection()).toEqual([0, 3]);
    });

    await user.keyboard("{Backspace}");

    expect(box()).toHaveValue("");
    expect(onChangeSpy).toHaveBeenCalledTimes(1);
    expect(chipNamesBehindList()).toEqual(["Remove Duck"]);
    expect(screen.getAllByRole("option")).toHaveLength(hosts.length);
  });

  describe("keeps the list open after a pick or a removal, since several values can be chosen", () => {
    it("removes a checked option pressed in the list and stays open", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness initial={["Duck", "Human"]} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: /^Duck/ }));

      expect(onChangeSpy).toHaveBeenLastCalledWith(["Human"]);
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveFocus();
      expect(chipNamesBehindList()).toEqual(["Remove Human"]);
      expect(screen.getByRole("option", { name: /^Duck/ })).toHaveAttribute("aria-checked", "false");

      // ...and the next press still works in the same visit.
      await user.click(screen.getByRole("option", { name: /^Swine/ }));
      expect(onChangeSpy).toHaveBeenLastCalledWith(["Human", "Swine"]);
      expect(box()).toHaveAttribute("aria-expanded", "true");
    });

    it("stays open after Enter on the highlighted option, and Enter picks the next one", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await screen.findAllByRole("option");
      // Chicken, Duck: down twice.
      await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

      expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveFocus();

      // Narrow the list to Human and take the first match.
      await user.type(box(), "hum");
      await user.keyboard("{ArrowDown}{Enter}");

      expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck", "Human"]);
      expect(box()).toHaveAttribute("aria-expanded", "true");
    });

    // Base UI keeps a highlight on a list position. A pick or a removal moves
    // no row (a typed query stays), so the highlight stays on the toggled row,
    // as in a native multi-select; a change of the head rows (the values the
    // options lack) moves the rows under it, so the highlight is dropped and
    // the next Enter changes nothing.
    describe("keeps the highlight on the toggled row, or drops it when the rows under it change", () => {
      function expectNoHighlight() {
        expect(box()).not.toHaveAttribute("aria-activedescendant");
        expect(document.querySelector("[role='option'][data-highlighted]")).toBeNull();
      }

      function expectHighlighted(name: RegExp) {
        const option = screen.getByRole("option", { name });
        expect(option).toHaveAttribute("data-highlighted");
        expect(box()).toHaveAttribute("aria-activedescendant", option.id);
      }

      it("with nothing typed, Enter checks the highlighted row, and Enter again unchecks it", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        render(<Harness onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await screen.findAllByRole("option");
        // Chicken, Duck: down twice.
        await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
        expectHighlighted(/^Duck/);
        expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-checked", "true");

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenCalledTimes(2);
        expect(onChangeSpy).toHaveBeenLastCalledWith([]);
        expectHighlighted(/^Duck/);
        expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-checked", "false");
        expect(chipNamesBehindList()).toEqual([]);
      });

      it("type, pick, type, pick: each typed text replaces the last, and a third Enter toggles the highlighted row off", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        render(<Harness onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await user.type(box(), "duc");
        await user.keyboard("{ArrowDown}{Enter}");
        // The matches stay, so the highlight stays on the picked row.
        expect(box()).toHaveValue("duc");
        expectHighlighted(/^Duck/);
        await waitFor(() => {
          expect(textSelection()).toEqual([0, 3]);
        });
        // Typing replaces the selected text, and highlights nothing, as typing does.
        await user.keyboard("hum");
        expect(box()).toHaveValue("hum");
        expectNoHighlight();
        await user.keyboard("{ArrowDown}{Enter}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck", "Human"]);
        expectHighlighted(/^Human/);
        await waitFor(() => {
          expect(textSelection()).toEqual([0, 3]);
        });
        // The caret moves to the end, so the selection below comes from the uncheck.
        act(() => {
          (box() as HTMLInputElement).setSelectionRange(3, 3);
        });

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenCalledTimes(3);
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
        expect(chipNamesBehindList()).toEqual(["Remove Duck"]);
        expect(screen.getByRole("option", { name: /^Human/ })).toHaveAttribute("aria-checked", "false");
        // Unchecking selects the typed text too.
        expect(box()).toHaveValue("hum");
        await waitFor(() => {
          expect(textSelection()).toEqual([0, 3]);
        });
      });

      it("after the options arrive while the list is open, moving a head value into its place", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        const { rerender } = render(<Harness options={[]} initial={["Duck"]} isLoading onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await screen.findAllByRole("option");
        await user.keyboard("{ArrowDown}");
        expectHighlighted(/^Duck/);

        rerender(<Harness options={hosts} initial={["Duck"]} onChangeSpy={onChangeSpy} />);

        // Duck leaves the head for its place, checked; the first row is now Chicken, not highlighted.
        await waitFor(() => {
          expect(optionTexts().map((text) => text.replace(/[\d,]+$/, ""))).toEqual([
            "Chicken",
            "Duck",
            "Human",
            "Mallard",
            "Swine",
            "Turkey",
            "Muscovy duck",
          ]);
        });
        expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-checked", "true");
        expectNoHighlight();

        await user.keyboard("{Enter}");
        expect(onChangeSpy).not.toHaveBeenCalled();
        expect(chipNamesBehindList()).toEqual(["Remove Duck"]);
      });

      it("with nothing typed, a keyboard removal keeps the highlight on the unchecked row", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        render(<Harness initial={["Duck", "Human"]} onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await screen.findAllByRole("option");
        // Chicken, Duck: Duck is checked in its place.
        await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Human"]);
        expectHighlighted(/^Duck/);
        expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-checked", "false");

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Human", "Duck"]);
        expect(chipNamesBehindList()).toEqual(["Remove Human", "Remove Duck"]);
      });

      it("after a removal by Backspace in the empty box, Enter toggles the highlighted row, not the removed one", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        render(<Harness initial={["Duck", "Human"]} onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await screen.findAllByRole("option");
        await user.keyboard("{ArrowDown}");
        expectHighlighted(/^Chicken/);

        await user.keyboard("{Backspace}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
        expect(box()).toHaveAttribute("aria-expanded", "true");
        // Human stays in its place, unchecked, and the highlight stays on Chicken.
        expect(screen.getAllByRole("option")[2]).toHaveTextContent(/^Human/);
        expect(screen.getAllByRole("option")[2]).toHaveAttribute("aria-checked", "false");
        expectHighlighted(/^Chicken/);

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck", "Chicken"]);
        expect(onChangeSpy).toHaveBeenCalledTimes(2);
      });

      it("after the removal of a value the options lack, which heads the list", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        render(<Harness initial={["Penguin", "Duck"]} onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await screen.findAllByRole("option");
        await user.keyboard("{ArrowDown}");
        expectHighlighted(/^Penguin/);

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
        // Every row moved up one, so a highlight kept on the first position would sit on Chicken.
        expectNoHighlight();

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenCalledTimes(1);
        expect(chipNamesBehindList()).toEqual(["Remove Duck"]);
      });

      // Pressing a chip moves focus to it, which closes the list (and so its
      // highlight) before the removal: the next Enter cannot toggle a row either.
      it("after a removal by a chip's remove button, which closes the list", async () => {
        const user = userEvent.setup();
        const onChangeSpy = vi.fn();
        render(<Harness initial={["Duck", "Human"]} onChangeSpy={onChangeSpy} />);

        await user.click(box());
        await screen.findAllByRole("option");
        await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
        await user.click(screen.getByRole("button", { name: "Remove Duck", hidden: true }));
        expect(onChangeSpy).toHaveBeenLastCalledWith(["Human"]);
        expect(box()).toHaveAttribute("aria-expanded", "false");
        await waitFor(() => {
          expect(box()).toHaveFocus();
        });

        await user.keyboard("{Enter}");
        expect(onChangeSpy).toHaveBeenCalledTimes(1);
        expect(chipNames()).toEqual(["Remove Human"]);
      });

      it("leaves the list's empty-message live region alone while it drops the highlight", async () => {
        const user = userEvent.setup();
        render(<Harness initial={["Penguin", "Duck"]} />);

        await user.click(box());
        await screen.findAllByRole("option");
        const written: string[] = [];
        const observer = new MutationObserver((records) => {
          for (const record of records)
            for (const node of Array.from(record.addedNodes)) written.push(node.textContent ?? "");
        });
        observer.observe(document.body, { subtree: true, childList: true, characterData: true });

        // Penguin heads the list; removing it drops the highlight through an empty commit.
        await user.keyboard("{ArrowDown}{Enter}");
        observer.disconnect();

        expect(chipNamesBehindList()).toEqual(["Remove Duck"]);
        expect(written.filter((text) => /No (matches|options)/.test(text))).toEqual([]);
      });
    });

    it.each([
      ["Escape", async (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
      ["Tab", async (user: ReturnType<typeof userEvent.setup>) => user.tab()],
      [
        "an outside press",
        async (user: ReturnType<typeof userEvent.setup>) =>
          // By text: the button is hidden from assistive tech while the list is open, which empties its name.
          user.click(screen.getByText("After")),
      ],
      [
        "the list button",
        async (user: ReturnType<typeof userEvent.setup>) =>
          user.click(screen.getByRole("button", { name: "Show Host (select up to 5) options", hidden: true })),
      ],
    ])("still closes on %s", async (_name, close) => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: /^Duck/ }));
      expect(box()).toHaveAttribute("aria-expanded", "true");

      await close(user);

      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });
      expect(box()).toHaveAttribute("aria-expanded", "false");
      expect(chipNames()).toEqual(["Remove Duck"]);
    });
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

  it("lists the options in their own order, the chosen ones checked in place", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Human", "Duck"]} />);

    await user.click(box());

    await waitFor(() => {
      expect(optionTexts().map((text) => text.replace(/[\d,]+$/, ""))).toEqual([
        "Chicken",
        "Duck",
        "Human",
        "Mallard",
        "Swine",
        "Turkey",
        "Muscovy duck",
      ]);
    });
    expect(
      screen.getAllByRole("option", { checked: true }).map((option) => option.textContent),
    ).toEqual(["Duck5,120", "Human98,000"]);
    expect(screen.getByRole("option", { name: /^Chicken/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("lists a chosen option that matches what is typed checked in its place among the matches", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Muscovy duck"]} />);

    await user.click(box());
    await user.type(box(), "duck");

    await waitFor(() => {
      expect(optionTexts().map((text) => text.replace(/[\d,]+$/, ""))).toEqual([
        "Duck",
        "Muscovy duck",
      ]);
    });
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
    ]);
  });

  describe("toggles an option where it is, so no row moves", () => {
    function rowStates() {
      return screen
        .getAllByRole("option")
        .map((option) => `${option.textContent.replace(/[\d,]+$/, "")}:${String(option.getAttribute("aria-checked"))}`);
    }

    it("checks a pressed option at the same index", async () => {
      const user = userEvent.setup();
      render(<Harness initial={["Turkey"]} />);

      await user.click(box());
      await screen.findAllByRole("option");
      const before = optionTexts();
      expect(before[2]).toMatch(/^Human/);

      await user.click(screen.getByRole("option", { name: /^Human/ }));

      expect(optionTexts()).toEqual(before);
      expect(rowStates()).toEqual([
        "Chicken:false",
        "Duck:false",
        "Human:true",
        "Mallard:false",
        "Swine:false",
        "Turkey:true",
        "Muscovy duck:false",
      ]);
      // The pointer's highlight stays on the row it pressed, and the input still points at it.
      const human = screen.getAllByRole("option")[2];
      expect(human).toHaveAttribute("data-highlighted");
      expect(box()).toHaveAttribute("aria-activedescendant", human.id);
    });

    it("unchecks a pressed checked option at the same index", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness initial={["Swine", "Duck"]} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await screen.findAllByRole("option");
      const before = optionTexts();

      await user.click(screen.getByRole("option", { name: /^Swine/ }));

      expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
      expect(optionTexts()).toEqual(before);
      expect(screen.getAllByRole("option")[4]).toHaveTextContent(/^Swine/);
      expect(screen.getAllByRole("option")[4]).toHaveAttribute("aria-checked", "false");
      expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-checked", "true");
    });

    it("lists a chosen value the options lack at the head, checked, where it can be unchecked", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness initial={["Duck", "Penguin"]} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await screen.findAllByRole("option");
      expect(rowStates()).toEqual([
        "Penguin:true",
        "Chicken:false",
        "Duck:true",
        "Human:false",
        "Mallard:false",
        "Swine:false",
        "Turkey:false",
        "Muscovy duck:false",
      ]);

      // It matches a query by its value, as it is shown.
      await user.type(box(), "pen");
      expect(rowStates()).toEqual(["Penguin:true"]);
      await user.clear(box());

      await user.click(screen.getByRole("option", { name: /^Penguin/ }));

      expect(onChangeSpy).toHaveBeenLastCalledWith(["Duck"]);
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(screen.queryByRole("option", { name: /^Penguin/ })).toBeNull();
      expect(rowStates()[1]).toBe("Duck:true");
    });

    it("at the limit keeps every row in place, the checked ones enabled and the rest disabled", async () => {
      const user = userEvent.setup();
      render(<Harness initial={["Turkey", "Duck", "Muscovy duck", "Human", "Swine"]} />);

      await user.click(box());
      await screen.findAllByRole("option");

      expect(rowStates()).toEqual([
        "Chicken:false",
        "Duck:true",
        "Human:true",
        "Mallard:false",
        "Swine:true",
        "Turkey:true",
        "Muscovy duck:true",
      ]);
      expect(
        screen.getAllByRole("option").map((option) => option.getAttribute("aria-disabled") === "true"),
      ).toEqual([true, false, false, true, false, false, false]);
    });
  });

  it("says in the list how many are chosen of how many it takes", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness />);

    await user.click(box());
    expect(await screen.findByText("Select up to 5")).toBeVisible();
    unmount();

    render(<Harness initial={["Duck", "Human"]} />);
    await user.click(box());
    expect(await screen.findByText("2 of 5 selected")).toBeVisible();
  });

  it("draws the chips inside the field, before the text box, with nothing under it", () => {
    const { container } = render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} />);

    const field = box().closest<HTMLElement>("[data-chip-field]");
    expect(field).not.toBeNull();
    const chips = screen.getByRole("list", { name: "Selected: Host (select up to 5)" });
    expect(field).toContainElement(chips);
    // In document order the chips come first, then the text box.
    expect(chips.compareDocumentPosition(box()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The limit note under the field is for screen readers only, so picking
    // the last allowed value adds no row under the field.
    expect(container.querySelector("#host-status")).toHaveClass("sr-only");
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

  it("at the maximum, offers no more picks and says so, and keeps the chosen ones removable", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard"]} onChangeSpy={onChangeSpy} />);

    expect(screen.queryByText(/Maximum 5 selected/)).toBeNull();
    await pick(user, /^Swine/);

    // The list stays open, so the status region is hidden from assistive tech
    // with the rest of the page; the input still reads it through aria-describedby.
    expect(box()).toHaveAttribute("aria-expanded", "true");
    expect(box()).toBeEnabled();
    expect(box()).toHaveFocus();
    expect(box()).toHaveAccessibleDescription("Maximum 5 selected. Remove one to add another.");
    expect(
      await screen.findByText("5 of 5 selected. Remove one to add another."),
    ).toBeVisible();
    expect(screen.getByRole("option", { name: /^Turkey/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("option", { name: /^Swine/ })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("option", { name: /^Turkey/ }));
    expect(onChangeSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("option", { name: /^Duck/ }));
    expect(onChangeSpy).toHaveBeenLastCalledWith(["Chicken", "Human", "Mallard", "Swine"]);
    expect(screen.queryByText(/Maximum 5 selected/)).toBeNull();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
    expect(chipNames()).toEqual(["Remove Chicken", "Remove Human", "Remove Mallard", "Remove Swine"]);
  });

  it("adds nothing from the keyboard at the limit: Enter on a disabled option does nothing, Space types", async () => {
    const user = userEvent.setup();
    const onChangeSpy = vi.fn();
    const onSubmit = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Harness
          initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]}
          onChangeSpy={onChangeSpy}
        />
      </form>,
    );

    await user.click(box());
    await screen.findAllByRole("option");
    // Chicken to Swine are chosen, checked in place; the sixth row is Turkey, disabled.
    await user.keyboard("{ArrowDown}".repeat(6));
    expect(screen.getByRole("option", { name: /^Turkey/ })).toHaveAttribute("data-highlighted");
    await user.keyboard("{Enter}");
    // Space is a character in a text box, not a list key: it is typed.
    await user.keyboard(" ");

    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    // The list is still open, so Base UI hides the chips from assistive tech.
    expect(screen.getAllByRole("button", { name: /^Remove /, hidden: true })).toHaveLength(5);
    expect(box()).toHaveValue(" ");
  });

  it("uses the `max` it is given in the limit and the message", () => {
    render(<Harness initial={["Duck", "Human"]} max={2} />);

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
    expect(chipNamesBehindList()).toEqual(["Remove H1", "Remove H5"]);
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

  describe("a list error with a retry", () => {
    it("shows the message in an alert with a Retry button that the control is still described by", async () => {
      const user = userEvent.setup();
      const onRetry = vi.fn();
      render(
        <Harness
          options={[]}
          initial={["Duck"]}
          error="The Data API did not respond within 30 seconds."
          onRetry={onRetry}
        />,
      );

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("The Data API did not respond within 30 seconds.");
      expect(box()).toHaveAccessibleDescription("The Data API did not respond within 30 seconds.");
      await user.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(onRetry).toHaveBeenCalledTimes(1);
      // The control carries on meanwhile.
      expect(chipNames()).toEqual(["Remove Duck"]);
    });

    it("keeps the message and shows Retrying… on a disabled, busy button while the retry runs", async () => {
      const user = userEvent.setup();
      const onRetry = vi.fn();
      render(
        <Harness
          options={[]}
          initial={["Duck"]}
          error="The Data API did not respond within 30 seconds."
          onRetry={onRetry}
          retrying
        />,
      );

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("The Data API did not respond within 30 seconds.");
      expect(box()).toHaveAccessibleDescription("The Data API did not respond within 30 seconds.");
      const button = within(alert).getByRole("button", { name: "Retrying…" });
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("aria-busy", "true");
      await user.click(button);
      expect(onRetry).not.toHaveBeenCalled();
    });

    it("keeps the bare message, with no Retry button, when nothing can be retried", () => {
      render(<Harness options={[]} initial={["Duck"]} error="The Data API did not respond within 30 seconds." />);

      expect(screen.getByText("The Data API did not respond within 30 seconds.")).toBeVisible();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    });

    it("shows no alert while the list has not failed, whatever its retry", () => {
      render(<Harness initial={["Duck"]} onRetry={vi.fn()} />);

      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    });
  });

  it("marks its listbox multiselectable, as its options carry aria-checked", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Duck"]} />);

    await user.click(box());

    const listbox = await screen.findByRole("listbox");
    expect(listbox).toHaveAttribute("aria-multiselectable", "true");
    expect(within(listbox).getByRole("option", { name: /Duck/ })).toHaveAttribute("aria-checked", "true");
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

    // The chips sit before the text box, so Tab leaves the control and Shift+Tab reaches them.
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(box()).toHaveFocus();
    await user.tab({ shift: true });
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

  it("changes nothing on Enter with nothing highlighted after typing: the list stays open and the text stays", async () => {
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

    await user.click(box());
    // Typing highlights nothing.
    await user.type(box(), "duck");
    expect(box()).not.toHaveAttribute("aria-activedescendant");

    await user.keyboard("{Enter}");

    expect(box()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Duck5,120",
      "Muscovy duck12",
    ]);
    expect(box()).toHaveValue("duck");
    expect(box()).toHaveFocus();
    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(chipNamesBehindList()).toEqual([]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("takes the chips out of the tab order while the list is open, and Shift+Tab still reaches them", async () => {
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

    await user.tab({ shift: true });

    expect(screen.getByRole("button", { name: "Remove Duck" })).toHaveFocus();
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("closes the list on Tab and moves on to the next control", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Duck"]} />);

    await user.click(box());
    await screen.findAllByRole("option");
    await user.tab();

    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    await waitFor(() => {
      expect(screen.queryByRole("option")).toBeNull();
    });
  });

  it("names its list button after the field", () => {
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
    const gate = createChangeGate();
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} gate={gate} />);

    await user.click(screen.getByRole("button", { name: "Remove Duck" }));
    await settleBackgroundWork();

    // The chip stays until the parent applies the removal, and focus waits for it where it is.
    expect(screen.getByRole("button", { name: "Remove Duck" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Duck" })).toHaveFocus();
    expect(box()).not.toHaveFocus();

    gate.release();

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove Duck" })).toBeNull();
    });
    await waitFor(() => {
      expect(box()).toHaveFocus();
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
      // The first 100 sources and "Load more".
      expect(screen.getAllByRole("option")).toHaveLength(101);
    });
    const listbox = screen.getByRole("listbox");
    expect(within(listbox).getAllByRole("option")).toHaveLength(101);
    // The row's text is its accessible name.
    const loadMoreEntry = screen.getAllByRole("option").at(-1);
    expect(loadMoreEntry).toHaveTextContent("Load more 2,900 left");
    expect(loadMoreEntry).toHaveAccessibleName("Load more 2,900 left");

    await user.type(box(), "Source 2");

    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Load more 900 left" })).toBeVisible();
    });
    expect(screen.getAllByRole("option")).toHaveLength(101);

    // Exactly 100 matches: all of them are shown, so there is nothing more to load.
    await user.type(box(), "9");
    await waitFor(() => {
      expect(screen.queryByRole("option", { name: /^Load more/ })).toBeNull();
    });
    expect(screen.getAllByRole("option")).toHaveLength(100);

    await user.type(box(), "9");
    await waitFor(() => {
      expect(optionTexts()).toEqual(
        Array.from({ length: 10 }, (_, index) => `Source 299${String(index)}`),
      );
    });
  });

  describe("Load more", () => {
    const many = Array.from({ length: 3000 }, (_, index) => ({
      value: `Source ${String(index).padStart(4, "0")}`,
    }));

    function loadMore(remaining: string) {
      return screen.queryByRole("option", { name: `Load more ${remaining} left` });
    }

    it("renders the next 100 when pressed, keeping the list open, the query and the chips", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness options={many} initial={["Source 2999"]} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      // "Source 1" matches Source 1000 to Source 1999.
      await user.keyboard("Source 1");
      await waitFor(() => {
        expect(loadMore("900")).toBeVisible();
      });
      // Source 2999 is chosen and does not match, so only the first 100 matches and "Load more" are listed.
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
      expect(chipNamesBehindList()).toEqual(["Remove Source 2999"]);
      const names = screen.getAllByRole("option").map((option) => option.textContent);
      expect(names[99]).toBe("Source 1099");
      expect(names[100]).toBe("Source 1100");
      expect(names[199]).toBe("Source 1199");
      expect(statusTexts()).toContain("Showing 200 of 1,000 matches.");
    });

    it("chooses nothing when a press that began on another option is released on it", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness options={many} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      const entry = await screen.findByRole("option", { name: /^Load more/ });
      const pressed = await screen.findByRole("option", { name: "Source 0001" });
      // Press on a real option, drag to the entry while holding, and release there.
      await user.pointer([
        { keys: "[MouseLeft>]", target: pressed },
        { target: entry },
        { keys: "[/MouseLeft]" },
      ]);

      expect(onChangeSpy).not.toHaveBeenCalled();
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveValue("");
      expect(screen.getAllByRole("option")).toHaveLength(101);
    });

    // user-event sends no mouse events after a cancelled pointerdown (the spec), so the test above never
    // reaches the entry's own mouseup guard; an engine that still sends them (the guard exists for one) does.
    it("chooses nothing when the mouseup of a press that began on another option reaches it", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness options={many} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      const entry = await screen.findByRole("option", { name: /^Load more/ });
      // Hovering highlights it, as it does while a press is dragged over it.
      await user.hover(entry);
      fireEvent.mouseUp(entry, { button: 0 });

      expect(onChangeSpy).not.toHaveBeenCalled();
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveValue("");
      expect(screen.getAllByRole("option")).toHaveLength(101);
    });

    it("drops the entry once the last page is shown", async () => {
      const user = userEvent.setup();
      render(<Harness options={many.slice(0, 250)} />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: "Load more 150 left" }));
      await user.click(await screen.findByRole("option", { name: "Load more 50 left" }));

      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(250);
      });
      expect(screen.queryByRole("option", { name: /^Load more/ })).toBeNull();
    });

    it("is reached with the arrow keys and pressed with Enter without choosing it", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(<Harness options={many} onChangeSpy={onChangeSpy} />);

      await user.click(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
      await user.keyboard("{ArrowUp}");
      expect(screen.getByRole("option", { name: /^Load more/ })).toHaveAttribute(
        "data-highlighted",
      );

      await user.keyboard("{Enter}");

      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(box()).toHaveFocus();
      expect(onChangeSpy).not.toHaveBeenCalled();
      expect(chipNamesBehindList()).toEqual([]);
      // The highlight stays where Load more was: on the first option it added.
      expect(screen.getAllByRole("option")[100]).toHaveAttribute("data-highlighted");
      expect(screen.getAllByRole("option")[100]).toHaveTextContent("Source 0100");

      // Enter on a real option still chooses it.
      await user.keyboard("{Enter}");
      expect(onChangeSpy).toHaveBeenCalledWith(["Source 0100"]);
    });

    it("is offered at the limit too, and still chooses nothing", async () => {
      const user = userEvent.setup();
      const onChangeSpy = vi.fn();
      render(
        <Harness
          options={many}
          initial={["Source 0001", "Source 0002"]}
          max={2}
          onChangeSpy={onChangeSpy}
        />,
      );

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: /^Load more/ }));

      await waitFor(() => {
        // Two pages, the two chosen options among them, and "Load more".
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });
      expect(onChangeSpy).not.toHaveBeenCalled();
      expect(chipNamesBehindList()).toEqual(["Remove Source 0001", "Remove Source 0002"]);
    });

    it("starts again from the first page after a new query and after the list is closed", async () => {
      const user = userEvent.setup();
      render(<Harness options={many} />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: /^Load more/ }));
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });

      await user.type(box(), "Source 2");
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
      await user.clear(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
      expect(loadMore("2,900")).toBeVisible();

      await user.click(screen.getByRole("option", { name: /^Load more/ }));
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });

      await user.click(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
    });

    it("keeps its pages on a pick, typed or not, and goes back to one page when Tab closes a longer list", async () => {
      const user = userEvent.setup();
      render(<Harness options={many} />);

      await user.click(box());
      await user.click(await screen.findByRole("option", { name: /^Load more/ }));
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });

      await user.click(screen.getByRole("option", { name: "Source 0150" }));

      // Nothing was typed, so the picked row stays where it was, checked, on the second page.
      expect(screen.getAllByRole("option")).toHaveLength(201);
      expect(box()).toHaveAttribute("aria-expanded", "true");
      expect(screen.getAllByRole("option")[150]).toHaveTextContent("Source 0150");
      expect(screen.getAllByRole("option")[150]).toHaveAttribute("aria-checked", "true");

      // A typed query stays after a pick, so the matches keep their pages too.
      await user.type(box(), "Source 1");
      await user.click(await screen.findByRole("option", { name: /^Load more/ }));
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(201);
      });
      await user.click(screen.getByRole("option", { name: "Source 1150" }));
      expect(screen.getAllByRole("option")).toHaveLength(201);
      expect(box()).toHaveValue("Source 1");
      expect(screen.getAllByRole("option")[150]).toHaveTextContent("Source 1150");
      expect(screen.getAllByRole("option")[150]).toHaveAttribute("aria-checked", "true");

      // Tab closes the list without Base UI reporting a change, so the cap resets there.
      await user.tab();
      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });
      await user.click(box());
      await waitFor(() => {
        expect(screen.getAllByRole("option")).toHaveLength(101);
      });
    });
  });

  it("is fully disabled when `disabled` is set", () => {
    render(<Harness initial={["Duck"]} disabled />);

    expect(box()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Duck" })).toBeDisabled();
  });
});

/**
 * jsdom has no layout: the field is `fieldWidth` wide, every chip 60px, the
 * "+N" chip 28px at its widest, the list button's box 28px, the text box
 * styled as `input` says (jsdom computes no Tailwind), and a ResizeObserver
 * reports each element once, after the commit that observed it, as browsers
 * do (or, with `reportSizes: false`, never).
 */
function stubChipGeometry({
  fieldWidth,
  input = {},
  reportSizes = true,
}: {
  fieldWidth: number;
  input?: Partial<Record<"minWidth" | "paddingLeft" | "paddingRight", string>>;
  reportSizes?: boolean;
}) {
  const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  const rect = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect");
  const originalResizeObserver = globalThis.ResizeObserver as typeof ResizeObserver | undefined;

  beforeEach(() => {
    globalThis.ResizeObserver = class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe = () => {
        if (!reportSizes) return;
        queueMicrotask(() => {
          this.callback([], this);
        });
      };
      unobserve = () => undefined;
      disconnect = () => undefined;
    };
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.hasAttribute("data-chip-field") ? fieldWidth : 0;
      },
    });
    Object.defineProperty(Element.prototype, "getBoundingClientRect", {
      configurable: true,
      value(this: Element) {
        const width =
          this.tagName === "LI"
            ? 60
            : this.hasAttribute("data-chip-trigger") || this.hasAttribute("data-chip-more-measure")
              ? 28
              : 0;
        return DOMRect.fromRect({ width, height: 20 });
      },
    });
    const computedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = computedStyle(element, pseudo);
      if (element.tagName !== "INPUT") return style;
      return new Proxy(style, {
        get: (target, key) => {
          if (typeof key === "string" && key in input) return input[key as keyof typeof input];
          const value = Reflect.get(target, key) as unknown;
          // jsdom's methods check their receiver.
          return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        },
      });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (originalResizeObserver) globalThis.ResizeObserver = originalResizeObserver;
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
    if (clientWidth) Object.defineProperty(HTMLElement.prototype, "clientWidth", clientWidth);
    if (rect) Object.defineProperty(Element.prototype, "getBoundingClientRect", rect);
  });
}

describe("ChipMultiSelect in a narrow field", () => {
  // 200px leaves 171px beside the list button: two 60px chips and the "+N" chip.
  stubChipGeometry({ fieldWidth: 200 });

  it("shows the chips that fit and a +N button for the rest, on one row", async () => {
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} />);

    expect(
      await screen.findByRole("button", { name: "3 more selected, open list" }),
    ).toHaveTextContent("+3");
    expect(chipNames()).toEqual(["Remove Chicken", "Remove Duck"]);
  });

  it("opens the list with the chosen options checked when +N is pressed", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} />);

    await user.click(await screen.findByRole("button", { name: "3 more selected, open list" }));

    await waitFor(() => {
      expect(
        screen.getAllByRole("option", { checked: true }).map((option) => option.textContent.replace(/[\d,]+$/, "")),
      ).toEqual(["Chicken", "Duck", "Human", "Mallard", "Swine"]);
    });
    expect(box()).toHaveFocus();
  });

  it("shows every chip when they fit", async () => {
    render(<Harness initial={["Chicken", "Duck"]} />);
    await settleBackgroundWork();

    expect(chipNames()).toEqual(["Remove Chicken", "Remove Duck"]);
    expect(screen.queryByRole("button", { name: /more selected/ })).toBeNull();
  });
});

describe("ChipMultiSelect fitting its chips before a ResizeObserver reports", () => {
  // As in a browser frame between the commit and the observer's first report:
  // the fit must already be committed, or the new chips are painted spilling
  // under the text box first.
  stubChipGeometry({ fieldWidth: 200, reportSizes: false });

  it("fits a new set of chips in the commit that draws them", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["Chicken", "Duck"]} />);
    expect(chipNames()).toEqual(["Remove Chicken", "Remove Duck"]);

    await user.click(box());
    await user.click(await screen.findByRole("option", { name: /^Human/ }));

    // The list is open, so every chip is hidden from assistive tech; the drawn ones are those not marked hidden.
    const drawn = Array.from(document.querySelectorAll("[data-chip-field] li:not([aria-hidden]) button"));
    expect(drawn.map((chip) => chip.getAttribute("aria-label"))).toEqual(["Remove Chicken", "Remove Duck"]);
    expect(screen.getByRole("button", { name: "1 more selected, open list", hidden: true })).toHaveTextContent("+1");
  });

  it("keeps its width from the form, not from the chips drawn in it", () => {
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} />);

    // Without inline-size containment the field grows with its chips in the
    // form's flex row, and the fit measures a field it then shrinks.
    expect(box().closest("[data-chip-field]")).toHaveClass("contain-inline-size");
    expect(chipNames()).toEqual(["Remove Chicken", "Remove Duck"]);
  });

  it("hides a chip that no longer fits at once, with no transition", () => {
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} />);

    // A hidden chip is `invisible absolute`, so it sits over the first chip; a
    // `transition-all` would animate its visibility and keep it drawn there for
    // 150ms. Only the colors and the focus ring may animate.
    const hidden = document.querySelector("[data-chip-field] li[aria-hidden] button");
    expect(hidden).not.toBeNull();
    for (const chip of [
      ...document.querySelectorAll("[data-chip-field] li button"),
      ...document.querySelectorAll("[data-chip-more], [data-chip-more-measure]"),
    ]) {
      expect(chip).not.toHaveClass("transition-all");
      expect(chip).toHaveClass("transition-[color,background-color,border-color,box-shadow,opacity]");
    }
  });
});

describe("ChipMultiSelect with thousands of options in a narrow field", () => {
  stubChipGeometry({ fieldWidth: 200 });

  const many = Array.from({ length: 3000 }, (_, index) => ({
    value: `Source ${String(index).padStart(4, "0")}`,
  }));
  const chosen = ["Source 0001", "Source 0002", "Source 0003", "Source 0004", "Source 0005"];

  it("starts again from the first page when +N opens the list after Tab closed a longer one", async () => {
    const user = userEvent.setup();
    render(<Harness options={many} initial={chosen} />);
    const more = await screen.findByRole("button", { name: "3 more selected, open list" });

    await user.click(more);
    await user.click(await screen.findByRole("option", { name: /^Load more/ }));
    await waitFor(() => {
      // Two pages, the five chosen options among them, and "Load more".
      expect(screen.getAllByRole("option")).toHaveLength(201);
    });

    // Tab closes the list without Base UI reporting a change, so the cap must reset here.
    await user.keyboard("{Tab}");
    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
    await user.click(await screen.findByRole("button", { name: "3 more selected, open list" }));

    // One page and "Load more".
    await waitFor(() => {
      expect(screen.getAllByRole("option")).toHaveLength(101);
    });
  });
});

describe("ChipMultiSelect at its limit in a field just wide enough by min-width alone", () => {
  // At the limit the box's min-width is 8px, but its 6px + 10px padding is its
  // real floor (border-box). By min-width the five 60px chips fit in
  // 337 - 8 - 28 - 1 = 300px; by the padding only 292px are free, so the
  // fifth chip must collapse into "+1" rather than slide under the box.
  stubChipGeometry({
    fieldWidth: 337,
    input: { minWidth: "8px", paddingLeft: "6px", paddingRight: "10px" },
  });

  it("counts the text box's padding as its narrowest width", async () => {
    render(<Harness initial={["Chicken", "Duck", "Human", "Mallard", "Swine"]} />);

    expect(
      await screen.findByRole("button", { name: "1 more selected, open list" }),
    ).toHaveTextContent("+1");
    expect(chipNames()).toEqual([
      "Remove Chicken",
      "Remove Duck",
      "Remove Human",
      "Remove Mallard",
    ]);
  });
});

describe("fitChipCount", () => {
  it("keeps every chip when they all fit, without room for a +N chip", () => {
    expect(fitChipCount([50, 50, 50], 158, 4, 30)).toBe(3);
  });

  it("keeps the chips that fit beside the +N chip", () => {
    // 50 + 4 + 50 + 4 + 30 = 138.
    expect(fitChipCount([50, 50, 50, 50], 140, 4, 30)).toBe(2);
    expect(fitChipCount([50, 50, 50, 50], 137, 4, 30)).toBe(1);
  });

  it("shows only the +N chip when not even one chip fits beside it", () => {
    expect(fitChipCount([120, 50], 100, 4, 30)).toBe(0);
  });

  it("keeps nothing for no chips", () => {
    expect(fitChipCount([], 100, 4, 30)).toBe(0);
  });
});
