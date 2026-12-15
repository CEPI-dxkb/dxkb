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

  it("lists the three themes with the current one checked", async () => {
    localStorage.setItem("theme", "bvbrc-light");
    renderSwitcher();
    await openMenu();

    const themes = screen.getByRole("group", { name: "Theme" });
    const options = Array.from(
      themes.querySelectorAll('[role="menuitemradio"]'),
    ).map((option) => option.textContent);
    expect(options).toEqual(["DXKB", "BV-BRC", "Violet"]);
    expect(screen.getByRole("menuitemradio", { name: "BV-BRC" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("checks Dark and the current theme when a dark theme is active", async () => {
    localStorage.setItem("theme", "bvbrc-dark");
    renderSwitcher();
    await openMenu();

    expect(screen.getByRole("menuitemradio", { name: "BV-BRC" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("switches the mode and keeps the theme", async () => {
    localStorage.setItem("theme", "violet-light");
    renderSwitcher();
    const user = await openMenu();

    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute(
        "data-theme",
        "violet-dark",
      );
    });
    expect(localStorage.getItem("theme")).toBe("violet-dark");
  });

  it("switches the theme and keeps the mode", async () => {
    localStorage.setItem("theme", "dxkb-dark");
    renderSwitcher();
    const user = await openMenu();

    await user.click(screen.getByRole("menuitemradio", { name: "BV-BRC" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute(
        "data-theme",
        "bvbrc-dark",
      );
    });
  });

  it("paints each preview with its own theme in the current mode", async () => {
    localStorage.setItem("theme", "dxkb-dark");
    const { baseElement } = renderSwitcher();
    await openMenu();

    const previews = Array.from(
      baseElement.querySelectorAll('[role="menuitemradio"] [data-theme]'),
    ).map((preview) => preview.getAttribute("data-theme"));
    expect(previews).toEqual(["dxkb-dark", "bvbrc-dark", "violet-dark"]);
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
