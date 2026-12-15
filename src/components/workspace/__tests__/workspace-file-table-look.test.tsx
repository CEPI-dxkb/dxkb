import { render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { WorkspaceDataTable } from "@/components/workspace/workspace-file-table";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { formatDate } from "@/lib/services/workspace/helpers";
import { noop } from "@/lib/utils";
import { preloadFileTableBody } from "@/test-helpers/file-table-body";
import { jsdomLocalStorage } from "@/test-helpers/storage";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/workspace/alice@bvbrc/home",
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom lays nothing out, so the real virtualizer would draw no table rows.
vi.mock("@tanstack/react-virtual", async () =>
  (await import("@/test-helpers/draw-all-virtualizer")).drawAllVirtualizerMock(),
);

class ResizeObserverStub {
  observe() {
    return undefined;
  }

  unobserve() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

vi.stubGlobal("ResizeObserver", ResizeObserverStub);

const listedAt = Date.UTC(2026, 11, 10, 12, 0);
const hour = 60 * 60 * 1000;
const day = 24 * hour;

function created(timestamp: number) {
  return { createdAt: new Date(timestamp).toISOString(), timestamp };
}

const experiments: WorkspaceItem = {
  id: "experiments",
  name: "Experiments",
  path: "/alice@bvbrc/home/Experiments",
  type: "folder",
  size: 0,
  ownerId: "alice@bvbrc",
  ...created(listedAt - 3 * hour),
};

const openData: WorkspaceItem = {
  id: "open-data",
  name: "Open data",
  path: "/alice@bvbrc/home/Open data",
  type: "folder",
  size: 0,
  permissions: { global: "r" },
  ...created(listedAt - 40 * day),
};

const hits: WorkspaceItem = {
  id: "hits",
  name: "hits.afa",
  path: "/alice@bvbrc/home/hits.afa",
  type: "aligned_protein_fasta",
  size: 2048,
  ownerId: "bob@bvbrc",
  ...created(listedAt - day),
};

const items = [experiments, openData, hits];

const memberCountByPath: Record<string, number> = {
  [experiments.path]: 3,
  [hits.path]: 1,
};

type TableProps = ComponentProps<typeof WorkspaceDataTable>;

function renderTable(overrides: Partial<TableProps> = {}) {
  const props: TableProps = {
    items,
    isLoading: false,
    path: "",
    username: "alice@bvbrc",
    sort: { field: "name", direction: "asc" },
    onSortChange: noop,
    memberCountByPath,
    selectedPaths: [],
    onSelect: noop,
    onItemDoubleClick: noop,
    listedAt,
    currentOwnerId: "alice@bvbrc",
    ...overrides,
  };
  const view = render(<WorkspaceDataTable {...props} />);
  return {
    ...view,
    rerenderWith: (next: Partial<TableProps>) => {
      view.rerender(<WorkspaceDataTable {...props} {...next} />);
    },
  };
}

const rowOf = (name: string) => {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`No row holds ${name}`);
  return row;
};

const region = () => screen.getByRole("region", { name: "Workspace items" });

/** A row's cell under the column header named `header` (CSS hides columns, the DOM keeps them). */
const cellUnder = (row: HTMLElement, header: string) => {
  const index = screen
    .getAllByRole("columnheader")
    .findIndex((head) => head.textContent.includes(header));
  const cell = row.querySelectorAll("td")[index];
  if (index < 0 || !(cell instanceof HTMLElement)) {
    throw new Error(`No ${header} cell in the row`);
  }
  return cell;
};

const bodyRows = () =>
  screen
    .getAllByRole("row")
    .filter((row) => row.closest("tbody") && !row.hasAttribute("aria-hidden"));

preloadFileTableBody();

beforeEach(() => {
  vi.stubGlobal("localStorage", jsdomLocalStorage());
  localStorage.clear();
});

describe("Workspace W1 look", () => {
  it("draws the W1 look", () => {
    renderTable();

    const row = rowOf("hits.afa");
    expect(row.className).toContain(
      "data-[selected=true]:hover:bg-grid-selected-stripe",
    );
    expect(row.className).not.toContain("parity");
    expect(within(row).getByText("hits.afa")).toHaveClass(
      "truncate",
      "font-medium",
      "text-foreground",
    );
    const chip = row.querySelector("[data-kind]");
    expect(chip).toHaveAttribute("data-kind", "alignment");
    expect(chip).toHaveAttribute("aria-hidden", "true");
    expect(within(row).getByText("Protein alignment")).toHaveAttribute(
      "title",
      "aligned_protein_fasta",
    );
    expect(within(row).getByText("2.0 KB")).toHaveClass(
      "text-grid-muted-foreground",
      "tabular-nums",
    );

    const time = within(row).getByText("Yesterday");
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("title", formatDate(hits.createdAt ?? ""));
    expect(time).toHaveAttribute("dateTime", hits.createdAt);

    expect(within(row).getByText("bob")).toBeInTheDocument();
    expect(within(row).getByText("B")).toHaveAttribute("data-tone", "violet");
    // Hidden, so the Owner cell reads "bob", not "B bob".
    expect(row.querySelector('[data-slot="avatar"]')).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(within(row).getByText("Only me")).toHaveClass("sr-only");

    const shared = rowOf("Experiments");
    expect(within(shared).getByText("3 hours ago")).toBeInTheDocument();
    expect(within(shared).getByTitle("3 members")).toBeInTheDocument();
    expect(within(shared).getByText("members")).toHaveClass("sr-only");
    expect(shared.querySelector("[data-kind]")).toHaveAttribute(
      "data-kind",
      "folder",
    );

    const open = rowOf("Open data");
    expect(within(open).getByText("Public")).toBeInTheDocument();
    expect(within(open).getByText("Last month")).toBeInTheDocument();

    expect(
      screen.getByRole("columnheader", { name: /Sharing/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /Members/ })).toBeNull();
    expect(region().style.getPropertyValue("--grid-row-h")).toBe("36px");
  });

  it("reads the signed-in user's own items as me, and other owners by name", () => {
    renderTable();

    const own = rowOf("Experiments");
    expect(within(cellUnder(own, "Owner")).getByText("me")).toBeInTheDocument();
    expect(within(own).getByTitle("alice@bvbrc")).toBeInTheDocument();
    // The avatar keeps the owner's initial and tone.
    expect(within(own).getByText("A")).toHaveAttribute("data-tone", "teal");
    expect(within(own).queryByText("alice")).toBeNull();

    const other = rowOf("hits.afa");
    expect(within(other).getByText("bob")).toBeInTheDocument();
    expect(within(other).queryByText("me")).toBeNull();
    expect(within(other).getByTitle("bob@bvbrc")).toBeInTheDocument();

    // No owner: a dash in the Owner cell, and no avatar.
    const unowned = rowOf("Open data");
    const ownerCell = cellUnder(unowned, "Owner");
    expect(ownerCell).toHaveTextContent(/^—$/);
    expect(ownerCell.querySelector('[data-slot="avatar"]')).toBeNull();
    expect(unowned.querySelector('[data-slot="avatar"]')).toBeNull();
  });

  it("reads full dates while the listing time is unknown, and plain text for an unreadable one", () => {
    const broken: WorkspaceItem = {
      ...hits,
      id: "broken",
      name: "broken.txt",
      path: "/alice@bvbrc/home/broken.txt",
      type: "txt",
      createdAt: "not a date",
      timestamp: Number.NaN,
    };
    renderTable({ items: [hits, broken], listedAt: undefined });

    const dated = within(rowOf("hits.afa")).getByText(
      formatDate(hits.createdAt ?? ""),
    );
    expect(dated.tagName).toBe("TIME");
    const undated = within(rowOf("broken.txt")).getByText("Invalid Date");
    expect(undated.tagName).not.toBe("TIME");
  });

  it("names the selectable rows' boxes and keeps the cursor marker on the select cell", () => {
    renderTable();

    const selectCell = screen
      .getByRole("checkbox", { name: "Select row hits.afa" })
      .closest("td");
    expect(selectCell?.className).toContain(
      "group-data-[active=true]/row:after:bg-grid-active",
    );
    expect(selectCell?.className).toMatch(/\bsticky\b/);
    expect(selectCell?.className).not.toContain("parity");
    expect(
      screen
        .getByRole("checkbox", { name: "Select row hits.afa" })
        .closest("[data-reveal]"),
    ).toHaveAttribute("data-reveal", "row");
    expect(
      screen
        .getByRole("checkbox", { name: /Select all items/ })
        .closest("[data-reveal]"),
    ).toHaveAttribute("data-reveal", "header");
  });

  it("keeps the parent row first, in the W1 look, with no checkbox", () => {
    renderTable({ path: "Experiments" });

    const first = bodyRows()[0];
    expect(first).toHaveTextContent("Parent folder");
    expect(first.className).not.toContain("parity");
    expect(first.className).toContain("hover:bg-grid-hover");
    expect(within(first).queryByRole("checkbox")).toBeNull();
    const label = within(first).getByText("Parent folder");
    expect(label).toHaveClass("text-grid-muted-foreground");
    expect(label).not.toHaveClass("italic");
    expect(label).not.toHaveClass("font-medium");
    expect(first.querySelector("[data-kind]")).toHaveAttribute(
      "data-kind",
      "neutral",
    );
    expect(first.querySelector("td")?.className).toContain(
      "group-data-[active=true]/row:after:bg-grid-active",
    );
  });

  it("draws the leading row in the W1 look at the root of the home workspace", () => {
    renderTable();

    const first = bodyRows()[0];
    expect(first).toHaveTextContent("View All Workspaces");
    expect(within(first).queryByRole("checkbox")).toBeNull();
    expect(within(first).getByText("View All Workspaces")).toHaveClass(
      "text-grid-muted-foreground",
    );
    expect(first.querySelector("[data-kind]")).toHaveAttribute(
      "data-kind",
      "neutral",
    );
  });

  it("marks the table while anything is selected, so every box shows", () => {
    const { rerenderWith } = renderTable();

    const wrapper = () => region().parentElement;
    expect(wrapper()).toHaveClass("group/files");
    expect(wrapper()).not.toHaveAttribute("data-any-selected");
    for (const box of screen.getAllByRole("checkbox", { name: /^Select row / })) {
      expect(box).toHaveAttribute("tabindex", "0");
    }

    rerenderWith({ selectedPaths: [hits.path] });

    expect(wrapper()).toHaveAttribute("data-any-selected");
    for (const box of screen.getAllByRole("checkbox", { name: /^Select row / })) {
      expect(box).toHaveAttribute("tabindex", "0");
    }
  });

  it("the header is quiet and the loading rows are hairline", () => {
    const { unmount } = renderTable();

    const name = screen.getByRole("columnheader", { name: /Name/ });
    expect(name.className).toContain("bg-card");
    expect(name.className).not.toContain("bg-muted");
    expect(name.className).not.toContain("border-r");
    expect(
      screen.getByRole("button", { name: "Sort by Name" }),
    ).toHaveAttribute("data-variant", "grid-sort-quiet");
    unmount();

    renderTable({ items: [], isLoading: true });
    const cells = [...document.querySelectorAll("tbody td")];
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      expect(cell.className).toContain("border-border/70");
    }
  });

  it("gives a folder's name link a focus ring the cell cannot clip", () => {
    renderTable();

    const link = screen.getByRole("link", { name: "Experiments" });
    expect(link).toHaveClass(
      "font-medium",
      "text-foreground",
      "hover:underline",
      "outline-none",
      "focus-visible:ring-2",
      "focus-visible:ring-inset",
      "focus-visible:ring-ring",
    );
  });
});
