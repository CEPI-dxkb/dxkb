import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { WorkspaceObjectSelectorView } from "../workspace-object-selector-view";
import type { WorkspaceObject } from "@/lib/services/workspace/types";

type ViewProps = React.ComponentProps<typeof WorkspaceObjectSelectorView>;

function renderView(objects: WorkspaceObject[], overrides: Partial<ViewProps> = {}) {
  const onObjectClick = vi.fn();
  const inputRef = createRef<HTMLDivElement>();
  const consoleError = vi.mocked(console.error);
  consoleError.mockClear();
  let props: ViewProps = {
    placeholder: "Search workspace objects",
    validationError: null,
    inputValue: "",
    searchQuery: "",
    objects,
    loading: false,
    error: null,
    showDropdown: false,
    highlightedIndex: -1,
    inputRef,
    inputElementRef: createRef<HTMLInputElement>(),
    dropdownRef: createRef<HTMLDivElement>(),
    itemRefs: { current: [] },
    onInputChange: vi.fn(),
    onInputFocus: vi.fn(),
    onInputKeyDown: vi.fn(),
    onToggleDropdown: vi.fn(),
    onObjectClick,
    onObjectHighlight: vi.fn(),
  };
  // The anchor ref attaches after the portal's mount layout effect, so the list opens on a rerender as in the app.
  const renderResult = render(<WorkspaceObjectSelectorView {...props} />);
  const setProps = (next: Partial<ViewProps>) => {
    props = { ...props, ...next };
    renderResult.rerender(<WorkspaceObjectSelectorView {...props} />);
  };
  setProps({ showDropdown: true, ...overrides });

  return { consoleError, onObjectClick, inputRef, setProps, ...renderResult };
}

const readsObject = {
  id: "object-id",
  name: "reads.fq",
  path: "/alice@bvbrc/home/reads.fq",
  type: "reads",
  isDirectory: false,
} satisfies WorkspaceObject;

describe("WorkspaceObjectSelectorView", () => {
  it("renders and selects distinct paths that share a backend id without key errors", () => {
    const objects = [
      {
        id: "shared-id",
        name: "first.fq",
        path: "/alice@bvbrc/home/first.fq",
        type: "reads",
        isDirectory: false,
      },
      {
        id: "shared-id",
        name: "second.fq",
        path: "/alice@bvbrc/home/second.fq",
        type: "reads",
        isDirectory: false,
      },
    ] satisfies WorkspaceObject[];
    const { consoleError, onObjectClick } = renderView(objects);

    const listbox = screen.getByRole("listbox");
    expect(listbox).toHaveClass("z-50");
    expect(listbox.style.getPropertyValue("--dropdown-max-height")).toBe("640px");
    expect(screen.getByRole("option", { name: /first\.fq/i })).toBeVisible();
    expect(screen.getByRole("option", { name: /second\.fq/i })).toBeVisible();
    fireEvent.click(screen.getByRole("option", { name: /second\.fq/i }));
    expect(onObjectClick).toHaveBeenCalledWith(objects[1]);
    expect(
      consoleError.mock.calls.some((args) =>
        args.some(
          (arg) =>
            typeof arg === "string" &&
            arg.includes("Encountered two children with the same key"),
        ),
      ),
    ).toBe(false);
  });

  it("keeps option focus on the combobox and exposes only a rendered active option", () => {
    const { setProps } = renderView([readsObject], {
      listboxId: "workspace-listbox",
      highlightedIndex: 0,
    });

    expect(screen.getByRole("listbox")).toHaveAttribute("id", "workspace-listbox");
    expect(screen.getByRole("option")).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "aria-activedescendant",
      "workspace-listbox-option-0",
    );

    setProps({ showDropdown: false });

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).not.toHaveAttribute(
      "aria-activedescendant",
    );
  });

  it("opens upward against the input with the upward cap when the space below is short", () => {
    const { inputRef, setProps } = renderView([readsObject], { showDropdown: false });
    const anchor = inputRef.current;
    if (!anchor) throw new Error("input anchor not mounted");
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 10, y: window.innerHeight - 100, width: 300, height: 40 }),
    );

    setProps({ showDropdown: true });

    const listbox = screen.getByRole("listbox");
    expect(listbox).toHaveClass("bottom-(--dropdown-bottom)");
    expect(listbox.style.getPropertyValue("--dropdown-bottom")).toBe("104px");
    expect(listbox.style.getPropertyValue("--dropdown-max-height")).toBe("360px");
  });

  it("says why the list failed to load and offers a Retry that asks again", () => {
    const onRetry = vi.fn();
    renderView([], { error: "Gateway timeout", onRetry });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Failed to load workspace objects: Gateway timeout",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("says how many of the matches are drawn, and offers Browse only when the field has it", () => {
    const { setProps } = renderView([readsObject], { matchCount: 1500 });

    expect(screen.getByRole("listbox")).toContainElement(
      screen.getByText("Showing 1 of 1,500. Type to narrow the list."),
    );
    expect(screen.getAllByRole("option")).toHaveLength(1);

    setProps({
      browse: { label: "Browse workspace files", disabled: false, onClick: vi.fn() },
    });
    expect(
      screen.getByText("Showing 1 of 1,500. Type to narrow the list, or use Browse."),
    ).toBeInTheDocument();

    setProps({ matchCount: 1 });
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
  });

  it("gives options their place in all matches, and describes the combobox only while the note shows", () => {
    const { setProps } = renderView([readsObject], { matchCount: 1500 });
    const combobox = screen.getByRole("combobox");

    expect(screen.getByRole("option")).toHaveAttribute("aria-posinset", "1");
    expect(screen.getByRole("option")).toHaveAttribute("aria-setsize", "1500");
    expect(combobox).toHaveAccessibleDescription(
      "Showing 1 of 1,500. Type to narrow the list.",
    );

    for (const hidden of [
      { loading: true },
      { error: "Gateway timeout" },
      { showDropdown: false },
      { matchCount: 1 },
    ]) {
      setProps(hidden);
      expect(combobox).not.toHaveAttribute("aria-describedby");
      setProps({ loading: false, error: null, showDropdown: true, matchCount: 1500 });
      expect(combobox).toHaveAttribute("aria-describedby");
    }
    setProps({ matchCount: undefined });
    expect(screen.getByRole("option")).toHaveAttribute("aria-setsize", "1");
  });

  it("announces the loading state, and says nothing matched for an empty list", () => {
    const { unmount } = renderView([], { loading: true });
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    unmount();

    renderView([], { searchQuery: "zzz" });
    expect(
      screen.getByText("No objects found matching your search"),
    ).toBeInTheDocument();
  });
});
