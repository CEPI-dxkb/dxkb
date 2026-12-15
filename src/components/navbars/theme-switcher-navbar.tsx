"use client";

import dynamic from "next/dynamic";
import { useState, type KeyboardEvent } from "react";
import { Palette } from "lucide-react";

function ThemeSwitcherTriggerButton({
  onActivate,
}: {
  onActivate?: () => void;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" && onActivate) {
      event.preventDefault();
      onActivate();
    }
  };

  return (
    <button
      type="button"
      data-slot="dropdown-menu-trigger"
      aria-label="Open theme selector"
      aria-haspopup="menu"
      aria-expanded={false}
      className="relative flex size-8 items-center justify-center rounded-full border border-white/30 text-white/80 transition-all duration-200 hover:border-white hover:bg-white/10 hover:text-white"
      onClick={onActivate}
      onKeyDown={onActivate ? handleKeyDown : undefined}
    >
      <Palette className="size-4" />
    </button>
  );
}

// Keep @base-ui/react/menu and ThemeMenuOptions out of every route's initial
// synchronous bundle; load on first activation and latch mounted thereafter.
const ThemeSwitcherMenu = dynamic(
  () =>
    import("./theme-switcher-menu").then((module) => module.ThemeSwitcherMenu),
  {
    ssr: false,
    loading: () => <ThemeSwitcherTriggerButton />,
  },
);

export function NavbarThemeSwitcher() {
  const [activated, setActivated] = useState(false);

  if (!activated) {
    return (
      <ThemeSwitcherTriggerButton
        onActivate={() => {
          setActivated(true);
        }}
      />
    );
  }

  return <ThemeSwitcherMenu />;
}
