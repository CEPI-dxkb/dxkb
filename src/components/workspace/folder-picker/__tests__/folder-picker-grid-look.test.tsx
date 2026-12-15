import { stubPickerBrowserApis, findOption, renderPicker } from "./fixtures/picker-harness";

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({ user: { id: "alice", username: "alice", realm: "bvbrc" } }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

stubPickerBrowserApis();

/**
 * The fill a row paints at rest: the `bg-*` class whose `data-[…]` conditions all hold on the row,
 * the one with the most of them winning (each adds an attribute selector's specificity). A class
 * behind any other variant (`hover:`, `after:`, `focus-visible:`) is not a resting fill.
 */
function restingFill(row: HTMLElement): string | undefined {
  let best: { fill: string; weight: number } | undefined;
  for (const name of row.className.split(/\s+/)) {
    const variants = name.split(":");
    const utility = variants.pop() ?? "";
    if (!utility.startsWith("bg-")) continue;
    const conditions = variants.map((variant) =>
      /^data-\[([\w-]+)=([\w-]+)\]$/.exec(variant),
    );
    const holds = conditions.every(
      (condition) =>
        condition !== null &&
        row.getAttribute(`data-${condition[1]}`) === condition[2],
    );
    if (holds && (best === undefined || conditions.length > best.weight)) {
      best = { fill: utility, weight: conditions.length };
    }
  }
  return best?.fill;
}

/**
 * The fills that can win on a hovered row: of the `bg-*` classes whose `data-[…]` conditions hold
 * (a `hover:` variant holds too), those with the most conditions, since each adds one class of
 * specificity. More than one distinct fill means the result rests on CSS emission order.
 */
function hoveredFills(row: HTMLElement): string[] {
  let weight = -1;
  let fills = new Set<string>();
  for (const name of row.className.split(/\s+/)) {
    const variants = name.split(":");
    const utility = variants.pop() ?? "";
    if (!utility.startsWith("bg-")) continue;
    const holds = variants.every((variant) => {
      if (variant === "hover") return true;
      const condition = /^data-\[([\w-]+)=([\w-]+)\]$/.exec(variant);
      return condition !== null && row.getAttribute(`data-${condition[1]}`) === condition[2];
    });
    if (!holds) continue;
    if (variants.length > weight) {
      weight = variants.length;
      fills = new Set([utility]);
    } else if (variants.length === weight) {
      fills.add(utility);
    }
  }
  return [...fills];
}

describe("FolderPicker rows take the bare grid look", () => {
  it("alternates parity down a column and marks no row before one is picked", async () => {
    renderPicker();
    const alpha = await findOption("Home", "Alpha");
    const rows = Array.from(
      alpha.parentElement?.querySelectorAll<HTMLElement>("[role=option]") ?? [],
    );

    expect(rows.length).toBeGreaterThan(1);
    rows.forEach((row, position) => {
      expect(row.getAttribute("data-parity")).toBe(
        position % 2 === 0 ? "even" : "odd",
      );
    });
    expect(rows.filter((row) => row.hasAttribute("data-selected"))).toHaveLength(0);
  });

  it("marks a clicked row selected and active", async () => {
    const { user } = renderPicker();
    const alpha = await findOption("Home", "Alpha");
    await user.click(alpha);

    expect(alpha).toHaveAttribute("data-selected", "true");
    expect(alpha).toHaveAttribute("data-active", "true");
  });

  it("marks only the current row selected; the open folder in the parent column is neutral", async () => {
    const { user } = renderPicker();
    await user.click(await findOption("Home", "Experiments"));
    await user.click(await findOption("Experiments", "Run1"));

    const run1 = await findOption("Experiments", "Run1");
    expect(run1).toHaveAttribute("data-selected", "true");
    expect(run1).toHaveAttribute("data-active", "true");
    expect(run1).not.toHaveAttribute("data-open");

    const parentRow = await findOption("Home", "Experiments");
    expect(parentRow).toHaveAttribute("aria-selected", "true");
    expect(parentRow).toHaveAttribute("data-open", "true");
    expect(parentRow).not.toHaveAttribute("data-selected");
    expect(parentRow).not.toHaveAttribute("data-active");
  });

  it("paints the open folder's row in grid-open, plain or striped, and the selected row in the selection fill", async () => {
    const { user } = renderPicker();
    await user.click(await findOption("Home", "Experiments"));
    await user.click(await findOption("Experiments", "Run1"));

    const parentRow = await findOption("Home", "Experiments");
    expect(restingFill(parentRow)).toBe("bg-grid-open");
    // The same row on the other stripe: the stripe never shows through the open fill.
    const striped = parentRow.getAttribute("data-parity") === "odd" ? "even" : "odd";
    parentRow.setAttribute("data-parity", striped);
    expect(restingFill(parentRow)).toBe("bg-grid-open");

    const run1 = await findOption("Experiments", "Run1");
    expect(restingFill(run1)).toMatch(/^bg-grid-selected(-stripe)?$/);
  });

  it("keeps the open folder's fill under the pointer on either stripe, by specificity alone", async () => {
    const { user } = renderPicker();
    await user.click(await findOption("Home", "Experiments"));
    await user.click(await findOption("Experiments", "Run1"));

    const parentRow = await findOption("Home", "Experiments");
    for (const parity of ["even", "odd"]) {
      parentRow.setAttribute("data-parity", parity);
      expect(hoveredFills(parentRow), parity).toEqual(["bg-grid-open"]);
    }
  });
});
