"use client";

import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  readSystemMode,
  setFollowSystem,
  useFollowSystem,
} from "@/hooks/use-follow-system";
import { defaultThemeBase, parseTheme, type ThemeMode } from "@/styles/themes";

export function ThemeMenuOptions() {
  const { theme, setTheme } = useTheme();
  const { mode } = parseTheme(theme);
  const following = useFollowSystem();

  return (
    <DropdownMenuRadioGroup
      variant="segmented"
      aria-label="Color mode"
      value={following ? "system" : mode}
      onValueChange={(next: ThemeMode | "system") => {
        if (next === "system") {
          setFollowSystem(true);
          setTheme(`${defaultThemeBase}-${readSystemMode()}`);
          return;
        }
        setFollowSystem(false);
        setTheme(`${defaultThemeBase}-${next}`);
      }}
    >
      <DropdownMenuRadioItem variant="segment" value="light">
        <Sun className="size-3.5" />
        Light
      </DropdownMenuRadioItem>
      <DropdownMenuRadioItem variant="segment" value="dark">
        <Moon className="size-3.5" />
        Dark
      </DropdownMenuRadioItem>
      <DropdownMenuRadioItem variant="segment" value="system">
        <Monitor className="size-3.5" />
        System
      </DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
  );
}
