import { applyGridKey, type GridCursorState } from "@/lib/grid/cursor";

const pageIds = ["a", "b", "c", "d"];

function state(overrides: Partial<GridCursorState> = {}): GridCursorState {
  return { pageIds, cursorId: null, anchorId: null, selectedIds: [], ...overrides };
}

describe("applyGridKey", () => {
  it("lands on the first row from no cursor, whichever way the arrow points", () => {
    for (const delta of [1, -1] as const) {
      expect(
        applyGridKey({ kind: "move", delta, mode: "select" }, state()),
      ).toEqual({ cursorId: "a", anchorId: "a", selection: ["a"] });
    }
  });

  it("moves the cursor and selects only its row", () => {
    expect(
      applyGridKey(
        { kind: "move", delta: 1, mode: "select" },
        state({ cursorId: "b", selectedIds: ["a", "b"] }),
      ),
    ).toEqual({ cursorId: "c", anchorId: "c", selection: ["c"] });
  });

  it("stops at the page's ends", () => {
    expect(
      applyGridKey({ kind: "move", delta: 1, mode: "select" }, state({ cursorId: "d" }))
        ?.cursorId,
    ).toBe("d");
    expect(
      applyGridKey({ kind: "move", delta: -1, mode: "select" }, state({ cursorId: "a" }))
        ?.cursorId,
    ).toBe("a");
  });

  it("moves the cursor alone with Ctrl/Cmd", () => {
    expect(
      applyGridKey(
        { kind: "move", delta: 1, mode: "cursor" },
        state({ cursorId: "a", anchorId: "a", selectedIds: ["a"] }),
      ),
    ).toEqual({ cursorId: "b", anchorId: "a" });
  });

  it("extends from the anchor with Shift, both ways", () => {
    expect(
      applyGridKey(
        { kind: "move", delta: 1, mode: "extend" },
        state({ cursorId: "c", anchorId: "b" }),
      ),
    ).toEqual({ cursorId: "d", anchorId: "b", selection: ["b", "c", "d"] });
    expect(
      applyGridKey(
        { kind: "move", delta: -1, mode: "extend" },
        state({ cursorId: "b", anchorId: "b" }),
      ),
    ).toEqual({ cursorId: "a", anchorId: "b", selection: ["a", "b"] });
  });

  it("extends from the cursor when the anchor left the page", () => {
    expect(
      applyGridKey(
        { kind: "move", delta: 1, mode: "extend" },
        state({ cursorId: "b", anchorId: "gone" }),
      ),
    ).toEqual({ cursorId: "c", anchorId: "b", selection: ["b", "c"] });
  });

  it("treats a cursor that left the page as none", () => {
    expect(
      applyGridKey({ kind: "move", delta: 1, mode: "select" }, state({ cursorId: "gone" }))
        ?.cursorId,
    ).toBe("a");
    expect(applyGridKey({ kind: "toggle" }, state({ cursorId: "gone" }))).toBeNull();
  });

  it("jumps to the ends with Home/End, Shift extending", () => {
    expect(
      applyGridKey({ kind: "edge", to: "last", extend: false }, state({ cursorId: "b" })),
    ).toEqual({ cursorId: "d", anchorId: "d", selection: ["d"] });
    expect(
      applyGridKey(
        { kind: "edge", to: "first", extend: true },
        state({ cursorId: "c", anchorId: "c" }),
      ),
    ).toEqual({ cursorId: "a", anchorId: "c", selection: ["a", "b", "c"] });
  });

  it("toggles the cursor row with Space", () => {
    expect(
      applyGridKey({ kind: "toggle" }, state({ cursorId: "b", selectedIds: ["a"] }))
        ?.selection,
    ).toEqual(["a", "b"]);
    expect(
      applyGridKey({ kind: "toggle" }, state({ cursorId: "b", selectedIds: ["a", "b"] }))
        ?.selection,
    ).toEqual(["a"]);
    expect(applyGridKey({ kind: "toggle" }, state())).toBeNull();
  });

  it("opens the cursor row, selecting it alone (even from a multi-row selection that includes it)", () => {
    expect(
      applyGridKey({ kind: "open" }, state({ cursorId: "c", selectedIds: ["a"] })),
    ).toEqual({ cursorId: "c", anchorId: "c", open: true, selection: ["c"] });
    expect(
      applyGridKey({ kind: "open" }, state({ cursorId: "c", selectedIds: ["c", "d"] })),
    ).toEqual({
      cursorId: "c",
      anchorId: "c",
      open: true,
      selection: ["c"],
    });
    expect(applyGridKey({ kind: "open" }, state())).toEqual({
      cursorId: null,
      anchorId: null,
      open: true,
    });
  });

  it("leaves a selection that is already the cursor row alone when Enter opens it", () => {
    expect(
      applyGridKey({ kind: "open" }, state({ cursorId: "c", selectedIds: ["c"] })),
    ).toEqual({ cursorId: "c", anchorId: "c", open: true });
  });

  it("clears with Esc, keeping the cursor", () => {
    expect(
      applyGridKey({ kind: "clear" }, state({ cursorId: "b", selectedIds: ["a", "b"] })),
    ).toEqual({ cursorId: "b", anchorId: null, selection: [] });
  });

  it("selects the page with Ctrl/Cmd+A", () => {
    expect(applyGridKey({ kind: "selectAll" }, state())?.selection).toEqual(pageIds);
  });

  it("keeps picks from other pages on Ctrl/Cmd+A, as the header checkbox does", () => {
    const effect = applyGridKey(
      { kind: "selectAll" },
      state({ selectedIds: ["other-page", pageIds[1]] }),
    );
    expect(effect?.selection).toEqual(["other-page", ...pageIds]);
  });

  it("does nothing to move on an empty page", () => {
    const empty = state({ pageIds: [] });
    expect(applyGridKey({ kind: "move", delta: 1, mode: "select" }, empty)).toBeNull();
    expect(applyGridKey({ kind: "edge", to: "last", extend: false }, empty)).toBeNull();
  });

  it("leaves / to the card's search box", () => {
    expect(applyGridKey({ kind: "focusSearch" }, state())).toBeNull();
  });
});
