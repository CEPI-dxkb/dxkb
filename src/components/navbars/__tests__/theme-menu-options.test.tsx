import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ThemeProvider } from "@/components/theme-provider";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { settleBackgroundWork } from "@/test-helpers/settle";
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
    stubMatchMedia(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lists Light, Dark and System with the current mode checked and no Theme group", async () => {
    localStorage.setItem("theme", "dxkb-light");
    renderSwitcher();
    await openMenu();

    const modes = screen.getByRole("group", { name: "Color mode" });
    const options = Array.from(
      modes.querySelectorAll('[role="menuitemradio"]'),
    ).map((option) => option.textContent);
    expect(options).toEqual(["Light", "Dark", "System"]);
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.queryByRole("group", { name: "Theme" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(3);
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

  it("checks System, not the resolved mode, while following the OS", async () => {
    stubMatchMedia(true);
    localStorage.setItem("theme", "dxkb-dark");
    localStorage.setItem("theme-follow-system", "1");
    renderSwitcher();
    await openMenu();

    expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("applies the OS mode when System is picked", async () => {
    stubMatchMedia(true);
    localStorage.setItem("theme", "dxkb-light");
    renderSwitcher();
    const user = await openMenu();

    await user.click(screen.getByRole("menuitemradio", { name: "System" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute(
        "data-theme",
        "dxkb-dark",
      );
    });
    expect(localStorage.getItem("theme-follow-system")).toBe("1");
  });

  it("stops following when Dark is picked and does not revert", async () => {
    stubMatchMedia(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "1");
    renderSwitcher();
    const user = await openMenu();

    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute(
        "data-theme",
        "dxkb-dark",
      );
    });
    expect(localStorage.getItem("theme-follow-system")).toBe("0");
    await settleBackgroundWork();
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
  });

  it("stops following when Light is picked and does not revert", async () => {
    stubMatchMedia(true);
    localStorage.setItem("theme", "dxkb-dark");
    localStorage.setItem("theme-follow-system", "1");
    renderSwitcher();
    const user = await openMenu();

    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute(
        "data-theme",
        "dxkb-light",
      );
    });
    expect(localStorage.getItem("theme-follow-system")).toBe("0");
    await settleBackgroundWork();
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
  });

  it("moves the check from System to Light when the OS mode already matches", async () => {
    stubMatchMedia(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "1");
    renderSwitcher();
    const user = await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));

    await waitFor(() => {
      expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
    });
    expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(localStorage.getItem("theme-follow-system")).toBe("0");
    expect(localStorage.getItem("theme")).toBe("dxkb-light");
  });

  it("starts following when System is picked and the OS mode already matches", async () => {
    stubMatchMedia(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "0");
    renderSwitcher();
    const user = await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await user.click(screen.getByRole("menuitemradio", { name: "System" }));

    await waitFor(() => {
      expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
    });
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(localStorage.getItem("theme-follow-system")).toBe("1");
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
  });

  it.each([
    ["Light", "dxkb-dark"],
    ["Dark", "dxkb-light"],
    ["System", "dxkb-light"],
  ])(
    "writes the follow flag before the theme when %s is picked",
    async (label, seededTheme) => {
      stubMatchMedia(true);
      localStorage.setItem("theme", seededTheme);
      renderSwitcher();
      const user = await openMenu();
      const setItem = vi.spyOn(Storage.prototype, "setItem");

      await user.click(screen.getByRole("menuitemradio", { name: label }));

      await waitFor(() => {
        expect(setItem.mock.calls.map(([key]) => key)).toContain("theme");
      });
      expect(setItem.mock.calls.slice(0, 2).map(([key]) => key)).toEqual([
        "theme-follow-system",
        "theme",
      ]);
    },
  );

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
