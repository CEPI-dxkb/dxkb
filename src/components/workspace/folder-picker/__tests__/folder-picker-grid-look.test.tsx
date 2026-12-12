import { stubPickerBrowserApis, findOption, renderPicker } from "./fixtures/picker-harness";

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({ user: { id: "alice", username: "alice", realm: "bvbrc" } }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

stubPickerBrowserApis();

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
});
