import { renderHook, act } from "@testing-library/react";
import { useTableKeyboardNavigation } from "@/hooks/use-table-keyboard-navigation";
import type React from "react";

type TestKeyEvent = Omit<React.KeyboardEvent, "preventDefault"> & {
  preventDefault: ReturnType<typeof vi.fn> & (() => void);
};

function createKeyEvent(
  overrides: Partial<React.KeyboardEvent> & { key: string },
): TestKeyEvent {
  return {
    key: overrides.key,
    preventDefault: vi.fn(),
    shiftKey: overrides.shiftKey ?? false,
    metaKey: overrides.metaKey ?? false,
    ctrlKey: overrides.ctrlKey ?? false,
    altKey: overrides.altKey ?? false,
    target: overrides.target,
    currentTarget: overrides.currentTarget,
  } as unknown as TestKeyEvent;
}

describe("useTableKeyboardNavigation", () => {
  const items = ["apple", "banana", "cherry", "date"];

  it("ArrowDown from no selection selects the first item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = -1;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowDown" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith("apple", {
      ctrlOrMeta: false,
      shift: false,
    });
  });

  it("ArrowDown moves to the next item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 0;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowDown" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onSelect).toHaveBeenCalledWith("banana", {
      ctrlOrMeta: false,
      shift: false,
    });
  });

  it("ArrowUp moves to the previous item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 2;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowUp" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onSelect).toHaveBeenCalledWith("banana", {
      ctrlOrMeta: false,
      shift: false,
    });
  });

  it("ArrowUp at first item stays at first item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 0;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowUp" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onSelect).toHaveBeenCalledWith("apple", {
      ctrlOrMeta: false,
      shift: false,
    });
  });

  it("ArrowDown at last item stays at last item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 3;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowDown" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onSelect).toHaveBeenCalledWith("date", {
      ctrlOrMeta: false,
      shift: false,
    });
  });

  it("Enter calls onEnter with focused item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 1;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "Enter" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(onEnter).toHaveBeenCalledWith("banana");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("Enter with no selection does nothing", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = -1;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "Enter" });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onEnter).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does nothing when disabled", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = -1;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        cursorIndex: focusedIndex,
        onExtend: vi.fn(),
        onSelect,
        onEnter,
        enabled: false,
      }),
    );

    const downEvent = createKeyEvent({ key: "ArrowDown" });
    const enterEvent = createKeyEvent({ key: "Enter" });

    act(() => {
      result.current.handleKeyDown(downEvent);
    });
    act(() => {
      result.current.handleKeyDown(enterEvent);
    });

    expect(onSelect).not.toHaveBeenCalled();
    expect(onEnter).not.toHaveBeenCalled();
    expect(downEvent.preventDefault).not.toHaveBeenCalled();
  });

  describe("with special rows", () => {
    it("ArrowDown navigates through leading row before items", () => {
      const onSelect = vi.fn();
      const onEnter = vi.fn();
      const onClearSelection = vi.fn();
      const focusedIndex = -1;

      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: focusedIndex,
          onExtend: vi.fn(),
          onSelect,
          onEnter,
          leadingOffset: 1,
          onClearSelection,
        }),
      );

      const event1 = createKeyEvent({ key: "ArrowDown" });
      act(() => {
        result.current.handleKeyDown(event1);
      });

      expect(result.current.focusedSpecialRow).toBe("leading");
      // A special row holds the cursor, never the selection, so reaching one leaves it alone.
      expect(onClearSelection).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("ArrowDown navigates through parent row after leading row", () => {
      const onSelect = vi.fn();
      const onEnter = vi.fn();
      const onClearSelection = vi.fn();
      const onLeadingEnter = vi.fn();
      const focusedIndex = -1;

      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: focusedIndex,
          onExtend: vi.fn(),
          onSelect,
          onEnter,
          leadingOffset: 1,
          parentOffset: 1,
          onClearSelection,
          onLeadingEnter,
        }),
      );

      act(() => {
        result.current.handleKeyDown(createKeyEvent({ key: "ArrowDown" }));
      });
      expect(result.current.focusedSpecialRow).toBe("leading");

      act(() => {
        result.current.handleKeyDown(createKeyEvent({ key: "ArrowDown" }));
      });
      expect(result.current.focusedSpecialRow).toBe("parent");
    });

    it("Enter on leading special row calls onLeadingEnter", () => {
      const onSelect = vi.fn();
      const onEnter = vi.fn();
      const onClearSelection = vi.fn();
      const onLeadingEnter = vi.fn();
      const focusedIndex = -1;

      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: focusedIndex,
          onExtend: vi.fn(),
          onSelect,
          onEnter,
          leadingOffset: 1,
          onClearSelection,
          onLeadingEnter,
        }),
      );

      act(() => {
        result.current.handleKeyDown(createKeyEvent({ key: "ArrowDown" }));
      });
      expect(result.current.focusedSpecialRow).toBe("leading");

      const enterEvent = createKeyEvent({ key: "Enter" });
      act(() => {
        result.current.handleKeyDown(enterEvent);
      });

      expect(enterEvent.preventDefault).toHaveBeenCalled();
      expect(onLeadingEnter).toHaveBeenCalled();
      expect(onEnter).not.toHaveBeenCalled();
    });

    it("Enter on parent special row calls onParentEnter", () => {
      const onSelect = vi.fn();
      const onEnter = vi.fn();
      const onClearSelection = vi.fn();
      const onParentEnter = vi.fn();
      const focusedIndex = -1;

      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: focusedIndex,
          onExtend: vi.fn(),
          onSelect,
          onEnter,
          parentOffset: 1,
          onClearSelection,
          onParentEnter,
        }),
      );

      act(() => {
        result.current.handleKeyDown(createKeyEvent({ key: "ArrowDown" }));
      });
      expect(result.current.focusedSpecialRow).toBe("parent");

      const enterEvent = createKeyEvent({ key: "Enter" });
      act(() => {
        result.current.handleKeyDown(enterEvent);
      });

      expect(enterEvent.preventDefault).toHaveBeenCalled();
      expect(onParentEnter).toHaveBeenCalled();
      expect(onEnter).not.toHaveBeenCalled();
    });

    it("ArrowUp from the first item takes the cursor off the items onto the parent row and keeps the selection", () => {
      const onClearSelection = vi.fn();
      const setCursorIndex = vi.fn();
      const onSelect = vi.fn();
      const { result, rerender } = renderHook(
        ({ cursor }: { cursor: number }) =>
          useTableKeyboardNavigation({
            items,
            cursorIndex: cursor,
            onExtend: vi.fn(),
            onSelect,
            onEnter: vi.fn(),
            parentOffset: 1,
            onClearSelection,
            setCursorIndex,
          }),
        { initialProps: { cursor: 0 } },
      );

      act(() => {
        result.current.handleKeyDown(createKeyEvent({ key: "ArrowUp" }));
      });

      expect(setCursorIndex).toHaveBeenCalledWith(-1);
      expect(onClearSelection).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
      // The owner applies the cursor; the special row shows once no item holds it.
      rerender({ cursor: -1 });
      expect(result.current.focusedSpecialRow).toBe("parent");
    });

    it("Ctrl+ArrowUp onto the parent row moves the cursor alone", () => {
      const onClearSelection = vi.fn();
      const setCursorIndex = vi.fn();
      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: 0,
          onExtend: vi.fn(),
          onSelect: vi.fn(),
          onEnter: vi.fn(),
          parentOffset: 1,
          onClearSelection,
          setCursorIndex,
        }),
      );

      act(() => {
        result.current.handleKeyDown(
          createKeyEvent({ key: "ArrowUp", ctrlKey: true }),
        );
      });

      expect(setCursorIndex).toHaveBeenCalledWith(-1);
      expect(onClearSelection).not.toHaveBeenCalled();
    });

    it("focuses a special row on request, as a click on it does", () => {
      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: -1,
          onExtend: vi.fn(),
          onSelect: vi.fn(),
          onEnter: vi.fn(),
          leadingOffset: 1,
          parentOffset: 1,
        }),
      );

      act(() => {
        result.current.setFocusedSpecialRow("parent");
      });

      expect(result.current.focusedSpecialRow).toBe("parent");
    });
  });

  describe("with onExtend (the grid model)", () => {
    function gridModel(
      focusedIndex: number,
      specialRows: { leadingOffset?: number; parentOffset?: number } = {},
    ) {
      const handlers = {
        onSelect: vi.fn(),
        onEnter: vi.fn(),
        onExtend: vi.fn(),
        onToggle: vi.fn(),
        onSelectAll: vi.fn(),
        onClearSelection: vi.fn(),
        setCursorIndex: vi.fn(),
        onEdge: vi.fn(),
      };
      const { result } = renderHook(() =>
        useTableKeyboardNavigation({
          items,
          cursorIndex: focusedIndex,
          ...specialRows,
          ...handlers,
        }),
      );
      const press = (overrides: Partial<React.KeyboardEvent> & { key: string }) => {
        const event = createKeyEvent(overrides);
        act(() => {
          result.current.handleKeyDown(event);
        });
        return event;
      };
      return { ...handlers, press, result };
    }

    it("Shift+ArrowDown extends to the next item", () => {
      const { onSelect, onExtend, press } = gridModel(0);

      const event = press({ key: "ArrowDown", shiftKey: true });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(onExtend).toHaveBeenCalledWith("banana");
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("Shift+ArrowUp extends to the previous item", () => {
      const { onExtend, press } = gridModel(2);

      press({ key: "ArrowUp", shiftKey: true });

      expect(onExtend).toHaveBeenCalledWith("banana");
    });

    it("End jumps to the last item", () => {
      const { onSelect, onExtend, onEdge, press } = gridModel(0);

      const event = press({ key: "End" });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(onSelect).toHaveBeenCalledWith("date", {
        ctrlOrMeta: false,
        shift: false,
      });
      expect(onExtend).not.toHaveBeenCalled();
      // FileTable scrolls the cursor into view after the arrows only.
      expect(onEdge).toHaveBeenCalledWith(3);
    });

    it("Shift+Home extends to the first item", () => {
      const { onSelect, onExtend, onEdge, press } = gridModel(2);

      press({ key: "Home", shiftKey: true });

      expect(onExtend).toHaveBeenCalledWith("apple");
      expect(onSelect).not.toHaveBeenCalled();
      expect(onEdge).toHaveBeenCalledWith(0);
    });

    describe("beside a leading and a parent row", () => {
      const specialRows = { leadingOffset: 1, parentOffset: 1 };

      it("Shift+ArrowUp at the first item extends to it and stays off the special rows", () => {
        const { onExtend, onClearSelection, setCursorIndex, press, result } =
          gridModel(0, specialRows);

        const event = press({ key: "ArrowUp", shiftKey: true });

        expect(event.preventDefault).toHaveBeenCalled();
        expect(onExtend).toHaveBeenCalledWith("apple");
        expect(onClearSelection).not.toHaveBeenCalled();
        expect(setCursorIndex).not.toHaveBeenCalledWith(-1);
        expect(result.current.focusedSpecialRow).toBeNull();
      });

      it("Shift+Home extends to the first item, not onto a special row", () => {
        const { onExtend, onSelect, onClearSelection, onEdge, setCursorIndex, press } =
          gridModel(2, specialRows);

        press({ key: "Home", shiftKey: true });

        expect(onExtend).toHaveBeenCalledWith("apple");
        expect(onSelect).not.toHaveBeenCalled();
        expect(onClearSelection).not.toHaveBeenCalled();
        expect(setCursorIndex).not.toHaveBeenCalledWith(-1);
        expect(onEdge).toHaveBeenCalledWith(0);
      });

      it.each([
        ["Shift+ArrowUp", "parent", "ArrowUp"],
        ["Shift+ArrowUp", "leading", "ArrowUp"],
        ["Shift+Home", "parent", "Home"],
      ] as const)(
        "%s with the cursor on the %s row does nothing: every item is below it",
        (_name, row, key) => {
          const {
            onExtend,
            onSelect,
            onClearSelection,
            onEdge,
            setCursorIndex,
            press,
            result,
          } = gridModel(-1, specialRows);
          act(() => {
            result.current.setFocusedSpecialRow(row);
          });

          const event = press({ key, shiftKey: true });

          // The key is still the grid's, so the page does not scroll.
          expect(event.preventDefault).toHaveBeenCalled();
          expect(onExtend).not.toHaveBeenCalled();
          expect(onSelect).not.toHaveBeenCalled();
          expect(onClearSelection).not.toHaveBeenCalled();
          expect(setCursorIndex).not.toHaveBeenCalled();
          expect(onEdge).not.toHaveBeenCalled();
          expect(result.current.focusedSpecialRow).toBe(row);
        },
      );

      it("Shift+ArrowDown from the parent row extends to the first item", () => {
        const { onExtend, onSelect, result, press } = gridModel(-1, specialRows);
        act(() => {
          result.current.setFocusedSpecialRow("parent");
        });

        press({ key: "ArrowDown", shiftKey: true });

        expect(onExtend).toHaveBeenCalledWith("apple");
        expect(onSelect).not.toHaveBeenCalled();
        expect(result.current.focusedSpecialRow).toBeNull();
      });

      it("Home moves the cursor onto the leading row, keeps the selection and scrolls to the top", () => {
        const { onSelect, onExtend, onClearSelection, onEdge, setCursorIndex, press } =
          gridModel(2, specialRows);

        const event = press({ key: "Home" });

        expect(event.preventDefault).toHaveBeenCalled();
        expect(setCursorIndex).toHaveBeenCalledWith(-1);
        expect(onSelect).not.toHaveBeenCalled();
        expect(onExtend).not.toHaveBeenCalled();
        expect(onClearSelection).not.toHaveBeenCalled();
        // A negative index scrolls the table to its top, where the special rows sit.
        expect(onEdge).toHaveBeenCalledWith(-1);
      });

      it("ArrowUp onto the parent row keeps the selection and leaves the scroll to the table", () => {
        const { onClearSelection, onEdge, setCursorIndex, press } = gridModel(
          0,
          specialRows,
        );

        press({ key: "ArrowUp" });

        expect(setCursorIndex).toHaveBeenCalledWith(-1);
        expect(onClearSelection).not.toHaveBeenCalled();
        // FileTable scrolls the cursor (here -1, the top) into view after an arrow.
        expect(onEdge).not.toHaveBeenCalled();
      });
    });

    it("Ctrl+ArrowDown moves the cursor without changing the selection", () => {
      const { onSelect, onExtend, setCursorIndex, press } = gridModel(1);

      press({ key: "ArrowDown", ctrlKey: true });

      expect(setCursorIndex).toHaveBeenCalledWith(2);
      expect(onSelect).not.toHaveBeenCalled();
      expect(onExtend).not.toHaveBeenCalled();
    });

    it("Space toggles the cursor row", () => {
      const { onToggle, press } = gridModel(1);

      const event = press({ key: " " });

      expect(event.preventDefault).toHaveBeenCalled();
      expect(onToggle).toHaveBeenCalledWith("banana");
    });

    it("ignores Space from a checkbox inside the grid", () => {
      const { onToggle, onSelect, press } = gridModel(1);
      const region = document.createElement("div");
      const checkbox = document.createElement("span");
      checkbox.setAttribute("role", "checkbox");
      region.append(checkbox);

      const event = press({
        key: " ",
        target: checkbox,
        currentTarget: region,
      });

      expect(onToggle).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it("Ctrl+A selects every item and Escape clears the selection", () => {
      const { onSelectAll, onClearSelection, press } = gridModel(1);

      press({ key: "a", ctrlKey: true });
      expect(onSelectAll).toHaveBeenCalledOnce();

      press({ key: "Escape" });
      expect(onClearSelection).toHaveBeenCalledOnce();
    });

    it("Enter opens the cursor item", () => {
      const { onEnter, press } = gridModel(3);

      press({ key: "Enter" });

      expect(onEnter).toHaveBeenCalledWith("date");
    });
  });
});
