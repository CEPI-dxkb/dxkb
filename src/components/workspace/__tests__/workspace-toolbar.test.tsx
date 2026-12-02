import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { WorkspaceToolbar } from "../workspace-toolbar";

type ToolbarProps = ComponentProps<typeof WorkspaceToolbar>;

function renderToolbar(overrides: Partial<ToolbarProps> = {}) {
  const props: ToolbarProps = {
    searchQuery: "",
    onSearchChange: vi.fn(),
    typeFilter: "all",
    onTypeFilterChange: vi.fn(),
    onRefresh: vi.fn(),
    isRefreshing: false,
    showHiddenFiles: false,
    onShowHiddenFilesChange: vi.fn(),
    onNewFolder: vi.fn(),
    onUpload: vi.fn(),
    ...overrides,
  };
  render(<WorkspaceToolbar {...props} />);
  return props;
}

async function openActionsMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Workspace actions" }));
  return { user, menu: await screen.findByRole("menu") };
}

describe("WorkspaceToolbar", () => {
  it("names each action by its label, which folds out of sight in a narrow pane", () => {
    renderToolbar();

    for (const name of ["Show hidden", "Refresh", "New Folder", "Upload"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("offers the same actions from the overflow menu", async () => {
    const props = renderToolbar();
    const { user, menu } = await openActionsMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "New Folder" }));

    expect(props.onNewFolder).toHaveBeenCalledTimes(1);
  });

  it("toggles hidden files from a checkbox item in the menu", async () => {
    const props = renderToolbar({ showHiddenFiles: true });
    const { user, menu } = await openActionsMenu();

    const item = within(menu).getByRole("menuitemcheckbox", {
      name: "Show hidden",
    });
    expect(item).toHaveAttribute("aria-checked", "true");
    await user.click(item);

    expect(props.onShowHiddenFilesChange).toHaveBeenCalledWith(
      false,
      expect.anything(),
    );
  });

  it("keeps the hidden-files toggle enabled when it has a handler", () => {
    renderToolbar({ showHiddenFiles: false });

    const button = screen.getByRole("button", { name: "Show hidden" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("title", "Show hidden files (e.g. .folder)");
  });

  it("disables the hidden-files toggle and says why when it does not apply", async () => {
    renderToolbar({ showHiddenFiles: true, onShowHiddenFilesChange: undefined });

    const button = screen.getByRole("button", { name: "Hide hidden" });
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute("title");
    // The disabled button takes no focus; its wrapper is the keyboard tab stop
    // that opens the reason tooltip.
    expect(button.parentElement).toHaveAttribute("tabindex", "0");
    // The tooltip is visual only, so the tab stop carries the reason as its name.
    expect(
      screen.getByRole("group", {
        name: "Hide hidden: Job results always show hidden outputs",
      }),
    ).toBe(button.parentElement);

    const { menu } = await openActionsMenu();
    expect(
      within(menu).getByText("Job results always show hidden outputs"),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitemcheckbox", { name: "Show hidden" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("disables write actions in the menu and says why", async () => {
    renderToolbar({ onNewFolder: undefined, onUpload: undefined });
    const { menu } = await openActionsMenu();

    expect(
      within(menu).getByText("You do not have write access in this directory"),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Upload" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("shows Refresh and New WS at the workspace root", async () => {
    const onNewWorkspace = vi.fn();
    renderToolbar({ isAtRoot: true, onNewWorkspace });

    expect(screen.getByRole("button", { name: "New WS" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Upload" }),
    ).not.toBeInTheDocument();

    const { user, menu } = await openActionsMenu();
    await user.click(within(menu).getByRole("menuitem", { name: "New WS" }));
    expect(onNewWorkspace).toHaveBeenCalledTimes(1);
  });
});
