import { gridKeyAction } from "@/lib/grid/keyboard";

const region = document.createElement("div");
const checkbox = document.createElement("span");
checkbox.setAttribute("role", "checkbox");
region.append(checkbox);

const ev = (
  key: string,
  target: EventTarget = region,
  m: Partial<KeyboardEvent> = {},
) => ({
  key,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  target,
  currentTarget: region,
  ...m,
});

it.each([
  [ev("ArrowDown"), { kind: "move", delta: 1, mode: "select" }],
  [ev("ArrowUp", region, { shiftKey: true }), { kind: "move", delta: -1, mode: "extend" }],
  [ev("ArrowDown", region, { ctrlKey: true }), { kind: "move", delta: 1, mode: "cursor" }],
  [ev("End", region, { shiftKey: true }), { kind: "edge", to: "last", extend: true }],
  [ev("Home"), { kind: "edge", to: "first", extend: false }],
  [ev(" "), { kind: "toggle" }],
  [ev("Enter"), { kind: "open" }],
  [ev("Escape"), { kind: "clear" }],
  [ev("a", region, { metaKey: true }), { kind: "selectAll" }],
  [ev("/"), { kind: "focusSearch" }],
])("maps %o", (e, action) => {
  expect(gridKeyAction(e as never)).toEqual(action);
});

it("returns null for keys the grid does not own", () => {
  expect(gridKeyAction(ev("a") as never)).toBeNull();
  expect(gridKeyAction(ev("x") as never)).toBeNull();
  expect(gridKeyAction(ev("ArrowDown", region, { altKey: true }) as never)).toBeNull();
});

it("ignores keys from a checkbox, link or field inside the grid", () => {
  expect(gridKeyAction(ev(" ", checkbox) as never)).toBeNull();
  const link = document.createElement("a");
  region.append(link);
  expect(gridKeyAction(ev("Enter", link) as never)).toBeNull();
  const input = document.createElement("input");
  region.append(input);
  expect(gridKeyAction(ev(" ", input) as never)).toBeNull();
});

it("selects all with Ctrl or Cmd+A, Caps Lock included", () => {
  expect(gridKeyAction(ev("a", region, { ctrlKey: true }) as never)).toEqual({ kind: "selectAll" });
  expect(gridKeyAction(ev("A", region, { metaKey: true }) as never)).toEqual({ kind: "selectAll" });
});

it("accepts keys from a table row inside the grid", () => {
  const row = document.createElement("tr");
  region.append(row);
  expect(gridKeyAction(ev("Enter", row) as never)).toEqual({ kind: "open" });
});
