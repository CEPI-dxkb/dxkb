import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useTheme } from "next-themes";

import { ThemeProvider } from "@/components/theme-provider";
import { setFollowSystem } from "@/hooks/use-follow-system";
import { stubMatchMedia, stubMatchMediaSwitch } from "@/test-helpers/match-media";
import { settleBackgroundWork } from "@/test-helpers/settle";

function prePaintScriptSource() {
  const { container, unmount } = render(<ThemeProvider />);
  const source = container.querySelector("script")?.textContent ?? "";
  unmount();
  return source;
}

/**
 * React never executes a script it renders on the client, so run the source as
 * a fresh script element. It runs in jsdom's own window, which `vi.stubGlobal`
 * does not reach, so that window borrows the stubbed `matchMedia`.
 */
function runScript(source: string) {
  const domWindow = (
    globalThis as unknown as { jsdom: { window: { matchMedia: unknown } } }
  ).jsdom.window;
  const ownMatchMedia = domWindow.matchMedia;
  domWindow.matchMedia = window.matchMedia;
  const script = document.createElement("script");
  script.textContent = source;
  document.body.append(script);
  script.remove();
  domWindow.matchMedia = ownMatchMedia;
}

function writeFromAnotherTab(key: string, value: string) {
  localStorage.setItem(key, value);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
  });
}

function PickLight() {
  const { setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => {
        setFollowSystem(false);
        setTheme("dxkb-light");
      }}
    >
      Light
    </button>
  );
}

describe("ThemeProvider pre-paint script", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function run(stored: string | null, flag: string | null, osDark: boolean) {
    stubMatchMedia(osDark);
    const source = prePaintScriptSource();
    if (stored !== null) localStorage.setItem("theme", stored);
    if (flag !== null) localStorage.setItem("theme-follow-system", flag);
    runScript(source);
    return [
      localStorage.getItem("theme"),
      localStorage.getItem("theme-follow-system"),
    ];
  }

  it.each([
    // [stored, flag, osDark, expected theme, expected flag]
    [null, null, true, "dxkb-dark", "1"],
    [null, null, false, "dxkb-light", "1"],
    ["system", null, true, "dxkb-dark", "1"],
    ["dxkb-light", "1", true, "dxkb-dark", "1"],
    ["dxkb-dark", "1", false, "dxkb-light", "1"],
    ["zinc-dark", "1", false, "dxkb-light", "1"],
    [null, "1", true, "dxkb-dark", "1"],
    ["dxkb-dark", "0", false, "dxkb-dark", "0"],
    ["zinc-light", "0", true, "dxkb-light", "0"],
    [null, "0", true, null, "0"],
    ["dxkb-dark", null, false, "dxkb-dark", null],
    ["zinc-dark", null, false, "dxkb-dark", null],
    ["orange-light", null, true, "dxkb-light", null],
  ] as const)(
    "stored %s, flag %s, OS dark %s gives %s / %s",
    (stored, flag, osDark, theme, followFlag) => {
      expect(run(stored, flag, osDark)).toEqual([theme, followFlag]);
    },
  );

  it("writes the flag before the theme, so another tab never sees a stale mode while following", () => {
    stubMatchMedia(true);
    const source = prePaintScriptSource();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    runScript(source);
    expect(setItem.mock.calls.map(([key]) => key)).toEqual([
      "theme-follow-system",
      "theme",
    ]);
  });

  it("does nothing when storage reads throw", () => {
    stubMatchMedia(true);
    const source = prePaintScriptSource();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => {
      runScript(source);
    }).not.toThrow();
  });

  it("does nothing when storage writes throw", () => {
    stubMatchMedia(true);
    const source = prePaintScriptSource();
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("quota");
      });
    expect(() => {
      runScript(source);
    }).not.toThrow();
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("writes no flag without a theme when matchMedia is unavailable", () => {
    stubMatchMedia(true);
    const source = prePaintScriptSource();
    vi.stubGlobal("matchMedia", undefined);
    runScript(source);
    expect(localStorage.getItem("theme-follow-system")).toBeNull();
    expect(localStorage.getItem("theme")).toBeNull();
  });
});

describe("ThemeProvider follow-system sync", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setFollowSystem(false);
  });

  it("applies the OS mode on mount", async () => {
    stubMatchMediaSwitch(true);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "1");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
    expect(localStorage.getItem("theme")).toBe("dxkb-dark");
  });

  it("follows an OS change while following", async () => {
    const os = stubMatchMediaSwitch(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "1");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    os.setMatches(true);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
    expect(localStorage.getItem("theme")).toBe("dxkb-dark");
    os.setMatches(false);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
  });

  it("ignores an OS change when the mode was picked explicitly", async () => {
    const os = stubMatchMediaSwitch(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "0");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    os.setMatches(true);
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    expect(localStorage.getItem("theme")).toBe("dxkb-light");
  });

  it("leaves a user with a saved theme and no flag alone", async () => {
    const os = stubMatchMediaSwitch(false);
    localStorage.setItem("theme", "dxkb-dark");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
    os.setMatches(true);
    os.setMatches(false);
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
  });

  it("keeps an explicit pick made while following", async () => {
    const os = stubMatchMediaSwitch(true);
    localStorage.setItem("theme", "dxkb-dark");
    localStorage.setItem("theme-follow-system", "1");
    render(
      <ThemeProvider>
        <PickLight />
      </ThemeProvider>,
    );
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    os.setMatches(false);
    os.setMatches(true);
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    expect(localStorage.getItem("theme")).toBe("dxkb-light");
    expect(localStorage.getItem("theme-follow-system")).toBe("0");
  });

  it("starts following when another tab turns the flag on", async () => {
    stubMatchMediaSwitch(true);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "0");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    writeFromAnotherTab("theme-follow-system", "1");
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
  });

  it("keeps an explicit pick another tab writes flag first", async () => {
    stubMatchMediaSwitch(true);
    localStorage.setItem("theme", "dxkb-dark");
    localStorage.setItem("theme-follow-system", "1");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
    writeFromAnotherTab("theme-follow-system", "0");
    writeFromAnotherTab("theme", "dxkb-light");
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    expect(localStorage.getItem("theme")).toBe("dxkb-light");
  });

  it("skips the OS write once another tab has cleared the flag", async () => {
    const os = stubMatchMediaSwitch(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "1");
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    localStorage.setItem("theme-follow-system", "0");
    os.setMatches(true);
    await settleBackgroundWork();
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    expect(localStorage.getItem("theme")).toBe("dxkb-light");
  });

  it("keeps following when the flag write was refused and is held in memory", async () => {
    const os = stubMatchMediaSwitch(false);
    localStorage.setItem("theme", "dxkb-light");
    const realSetItem = Storage.prototype.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation((key, value) => {
      if (key === "theme-follow-system") throw new Error("refused");
      realSetItem(key, value);
    });
    setFollowSystem(true);
    render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    os.setMatches(true);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
    });
  });

  it("does not reapply the OS mode over a data-theme set directly", async () => {
    stubMatchMediaSwitch(false);
    localStorage.setItem("theme", "dxkb-light");
    localStorage.setItem("theme-follow-system", "1");
    const { rerender } = render(<ThemeProvider />);
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-light");
    });
    document.documentElement.setAttribute("data-theme", "dxkb-dark");
    rerender(<ThemeProvider />);
    await settleBackgroundWork();
    expect(document.documentElement).toHaveAttribute("data-theme", "dxkb-dark");
  });
});
