export type GridKeyAction =
  | { kind: "move"; delta: -1 | 1; mode: "select" | "extend" | "cursor" }
  | { kind: "edge"; to: "first" | "last"; extend: boolean }
  | { kind: "toggle" }
  | { kind: "open" }
  | { kind: "clear" }
  | { kind: "selectAll" }
  | { kind: "focusSearch" };

const interactiveChild =
  '[role="checkbox"],button,a,input,select,textarea,[role="combobox"]';

type GridKeyEvent = Pick<
  KeyboardEvent,
  | "key"
  | "shiftKey"
  | "ctrlKey"
  | "metaKey"
  | "altKey"
  | "target"
  | "currentTarget"
>;

/** Null when the key is not the grid's, or the event came from an interactive child. */
export function gridKeyAction(e: GridKeyEvent): GridKeyAction | null {
  const { target } = e;
  if (e.altKey) return null;
  if (target instanceof Element) {
    if (target !== e.currentTarget && !(target instanceof HTMLTableRowElement)) {
      return null;
    }
    if (target.closest(interactiveChild)) return null;
  }
  const modifier = e.ctrlKey || e.metaKey;
  switch (e.key) {
    case "ArrowDown":
    case "ArrowUp": {
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const mode = e.shiftKey ? "extend" : modifier ? "cursor" : "select";
      return { kind: "move", delta, mode };
    }
    case "Home":
    case "End":
      return {
        kind: "edge",
        to: e.key === "Home" ? "first" : "last",
        extend: e.shiftKey,
      };
    case " ":
      return { kind: "toggle" };
    case "Enter":
      return { kind: "open" };
    case "Escape":
      return { kind: "clear" };
    case "a":
    case "A":
      return modifier ? { kind: "selectAll" } : null;
    case "/":
      return modifier ? null : { kind: "focusSearch" };
    default:
      return null;
  }
}
