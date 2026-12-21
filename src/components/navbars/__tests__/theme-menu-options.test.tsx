import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ThemeProvider } from "@/components/theme-provider";
import { valueImportsMatching } from "@/test-helpers/static-imports";
import { NavbarThemeSwitcher } from "../theme-switcher-navbar";

function renderSwitcher() {
  return render(
    <ThemeProvider>
      <NavbarThemeSwitcher />
    </ThemeProvider>,
  );
}

async function openMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open theme selector" }));
  await screen.findByRole("menu");
  return user;
}

describe("NavbarThemeSwitcher / ThemeMenuOptions", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    // next-themes watches prefers-color-scheme; jsdom has no matchMedia.
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: false,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists Light and Dark with the current mode checked and no Theme group", async () => {
    localStorage.setItem("theme", "dxkb-light");
    renderSwitcher();
    await openMenu();

    const modes = screen.getByRole("group", { name: "Color mode" });
    const options = Array.from(
      modes.querySelectorAll('[role="menuitemradio"]'),
    ).map((option) => option.textContent);
    expect(options).toEqual(["Light", "Dark"]);
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.queryByRole("group", { name: "Theme" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(2);
  });

  it("checks Dark when a dark theme is active", async () => {
    localStorage.setItem("theme", "dxkb-dark");
    renderSwitcher();
    await openMenu();

    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("switches the mode", async () => {
    localStorage.setItem("theme", "dxkb-light");
    renderSwitcher();
    const user = await openMenu();

    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute(
        "data-theme",
        "dxkb-dark",
      );
    });
    expect(localStorage.getItem("theme")).toBe("dxkb-dark");
  });

  it("moves a visitor on a retired theme to DXKB in the same mode", async () => {
    localStorage.setItem("theme", "zinc-dark");
    renderSwitcher();

    await waitFor(() => {
      expect(localStorage.getItem("theme")).toBe("dxkb-dark");
    });
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
  });

  it("renders a collapsed trigger before activation and opens on ArrowDown", async () => {
    const user = userEvent.setup();
    renderSwitcher();

    const trigger = screen.getByRole("button", { name: "Open theme selector" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    trigger.focus();
    await user.keyboard("{ArrowDown}");
    expect(await screen.findByRole("menu")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Open theme selector" }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("keeps DropdownMenu and ThemeMenuOptions out of theme-switcher-navbar static imports", () => {
    const file = resolve(__dirname, "../theme-switcher-navbar.tsx");
    const offenders = valueImportsMatching(
      readFileSync(file, "utf8"),
      dirname(file),
      /^@\/components\/(?:ui\/dropdown-menu|navbars\/(?:theme-menu-options|theme-switcher-menu))$/,
    );
    expect(offenders).toEqual([]);
  });
});
