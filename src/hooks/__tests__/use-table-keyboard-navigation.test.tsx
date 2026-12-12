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
        getFocusedIndex: () => focusedIndex,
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
        getFocusedIndex: () => focusedIndex,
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
        getFocusedIndex: () => focusedIndex,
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
        getFocusedIndex: () => focusedIndex,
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
        getFocusedIndex: () => focusedIndex,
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

  it("Shift+ArrowDown jumps to last item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 0;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        getFocusedIndex: () => focusedIndex,
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowDown", shiftKey: true });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onSelect).toHaveBeenCalledWith("date", {
      ctrlOrMeta: false,
      shift: false,
    });
  });

  it("Shift+ArrowUp jumps to first item", () => {
    const onSelect = vi.fn();
    const onEnter = vi.fn();
    const focusedIndex = 3;

    const { result } = renderHook(() =>
      useTableKeyboardNavigation({
        items,
        getFocusedIndex: () => focusedIndex,
        onSelect,
        onEnter,
      }),
    );

    const event = createKeyEvent({ key: "ArrowUp", shiftKey: true });

    act(() => {
      result.current.handleKeyDown(event);
    });

    expect(onSelect).toHaveBeenCalledWith("apple", {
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
        getFocusedIndex: () => focusedIndex,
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
        getFocusedIndex: () => focusedIndex,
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
        getFocusedIndex: () => focusedIndex,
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
          getFocusedIndex: () => focusedIndex,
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
      expect(onClearSelection).toHaveBeenCalled();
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
          getFocusedIndex: () => focusedIndex,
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
          getFocusedIndex: () => focusedIndex,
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
          getFocusedIndex: () => focusedIndex,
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
  });

  describe("with onExtend (the grid model)", () => {
    function gridModel(focusedIndex: number) {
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
          getFocusedIndex: () => focusedIndex,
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
      return { ...handlers, press };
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
