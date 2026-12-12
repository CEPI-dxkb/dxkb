import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceItemDetails } from "../workspace-item-details";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

vi.mock("@/lib/services/workspace/types", () => ({
  editTypeOptions: ["contigs", "reads", "csv", "txt", "json"],
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <div data-testid="tooltip-wrapper">{children}</div>,
  TooltipTrigger: ({ render }: { render: React.ReactNode }) => <div data-testid="tooltip-trigger">{render}</div>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <div data-testid="tooltip-content">{children}</div>,
}));

vi.mock("@/components/detail-panel", () => ({
  DetailPanel: {
    CollapsibleSection: ({
      children,
      label,
    }: {
      children: React.ReactNode;
      label: string;
    }) => (
      <div data-testid="collapsible-section" data-label={label}>
        {children}
      </div>
    ),
  },
}));

vi.mock("@/components/workspace/workspace-item-icon", () => ({
  WorkspaceItemIcon: () => <span data-testid="item-icon" />,
}));

const makeItem = (overrides?: Partial<WorkspaceItem>): WorkspaceItem =>
  ({
    id: "id-1",
    path: "/user/home/data.fasta",
    name: "data.fasta",
    type: "contigs",
    size: 1024,
    createdAt: "2024-01-01",
    ownerId: "user@bvbrc",
    ...overrides,
  });

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe("WorkspaceItemDetails", () => {
  it.each([
    ["renders the item owner without its realm", {}, "user"],
    [
      "renders the creation date",
      { createdAt: "2024-06-15T14:30:00" },
      "6/15/24, 2:30 PM",
    ],
    ["renders the item path", {}, "/user/home/data.fasta"],
  ] satisfies [string, Partial<WorkspaceItem>, string][])(
    "%s",
    (_name, overrides, text) => {
      renderWithQueryClient(
        <WorkspaceItemDetails item={makeItem(overrides)} />,
      );
      expect(screen.getByText(text)).toBeInTheDocument();
    },
  );

  it("renders children inside the details section", () => {
    renderWithQueryClient(
      <WorkspaceItemDetails item={makeItem()}>
        <div data-testid="custom-detail">Extra info</div>
      </WorkspaceItemDetails>,
    );
    expect(screen.getByTestId("custom-detail")).toBeInTheDocument();
  });

  it("includes current type in options even if not in editTypeOptions", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
      <WorkspaceItemDetails item={makeItem({ type: "custom_rare_type" })} />,
    );
    await user.click(screen.getByRole("combobox", { name: "File type" }));
    // The current type is offered beside the editable ones, in sorted order.
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["contigs", "csv", "custom_rare_type", "json", "reads", "txt"]);
  });

  it("does not repeat the current type when it is already an editable one", async () => {
    const user = userEvent.setup();
    renderWithQueryClient(
      <WorkspaceItemDetails item={makeItem({ type: "csv" })} />,
    );
    await user.click(screen.getByRole("combobox", { name: "File type" }));
    expect(
      (await screen.findAllByRole("option")).map((option) => option.textContent),
    ).toEqual(["contigs", "reads", "csv", "txt", "json"]);
  });

  describe("job_result type restrictions", () => {
    it("disables the type select for job_result items", () => {
      renderWithQueryClient(
        <WorkspaceItemDetails item={makeItem({ type: "job_result" })} />,
      );
      expect(screen.getByRole("combobox", { name: "File type" })).toBeDisabled();
    });

    it("does not disable the type select for non-job_result items", () => {
      renderWithQueryClient(
        <WorkspaceItemDetails item={makeItem({ type: "contigs" })} />,
      );
      expect(screen.getByRole("combobox", { name: "File type" })).toBeEnabled();
    });

    it("shows a tooltip for job_result items", () => {
      renderWithQueryClient(
        <WorkspaceItemDetails item={makeItem({ type: "job_result" })} />,
      );
      expect(screen.getByTestId("tooltip-wrapper")).toBeInTheDocument();
      expect(screen.getByTestId("tooltip-content")).toHaveTextContent(
        'Cannot change "job_result" type',
      );
    });

    it("does not render a tooltip for non-job_result items", () => {
      renderWithQueryClient(
        <WorkspaceItemDetails item={makeItem({ type: "contigs" })} />,
      );
      expect(screen.queryByTestId("tooltip-wrapper")).not.toBeInTheDocument();
    });
  });
});
