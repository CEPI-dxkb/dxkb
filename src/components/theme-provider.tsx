"use client"

import { useEffect } from "react"
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes"
import type { ThemeProviderProps } from "next-themes"
import { useFollowSystem } from "@/hooks/use-follow-system"
import { readStorageItem } from "@/lib/browser-storage"
import {
  darkSchemeQuery,
  defaultTheme,
  defaultThemeBase,
  followSystemKey,
  parseTheme,
  themeList,
} from "@/styles/themes"

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <>
      <PrePaintThemeScript storageKey={props.storageKey ?? "theme"} />
      <NextThemesProvider
        attribute="data-theme"
        themes={themeList}
        defaultTheme={defaultTheme}
        disableTransitionOnChange
        enableColorScheme={false}
        enableSystem={false}
        {...props}
      >
        <RetiredThemeReset />
        <FollowSystemSync />
        {children}
      </NextThemesProvider>
    </>
  )
}

/**
 * Gives a visitor who follows the OS its current mode, and a retired theme the
 * default in the same mode. Serialized into an inline script, so it may
 * reference only its arguments and browser globals.
 */
function prepareTheme(
  storageKey: string,
  followKey: string,
  themes: string[],
  base: string,
  darkQuery: string,
) {
  try {
    const stored = localStorage.getItem(storageKey)
    const flag = localStorage.getItem(followKey)
    const follows =
      flag === "1" || stored === "system" || (flag === null && stored === null)
    if (follows) {
      const mode = matchMedia(darkQuery).matches ? "dark" : "light"
      localStorage.setItem(followKey, "1")
      localStorage.setItem(storageKey, `${base}-${mode}`)
    } else if (stored && !themes.includes(stored)) {
      const mode = stored.endsWith("-dark") ? "dark" : "light"
      localStorage.setItem(storageKey, `${base}-${mode}`)
    }
  } catch {
    // storage or matchMedia unavailable
  }
}

/**
 * Runs before first paint, ahead of NextThemesProvider's own inline script, so
 * that script sees the resolved value.
 */
function PrePaintThemeScript({ storageKey }: { storageKey: string }) {
  const args = JSON.stringify([
    storageKey,
    followSystemKey,
    themeList,
    defaultThemeBase,
    darkSchemeQuery,
  ])
  return (
    <script
      suppressHydrationWarning
      dangerouslySetInnerHTML={{
        __html: `(${prepareTheme.toString()})(${args.slice(1, -1)})`,
      }}
    />
  )
}

/**
 * The same reset for a retired theme written by a tab running the previous
 * build (next-themes follows the storage event).
 */
function RetiredThemeReset() {
  const { theme, setTheme } = useTheme()

  useEffect(() => {
    if (theme && !themeList.includes(theme)) {
      setTheme(`${defaultThemeBase}-${parseTheme(theme).mode}`)
    }
  }, [theme, setTheme])

  return null
}

/**
 * Reads matchMedia in the effect, not through a store snapshot: during
 * hydration a snapshot is the server's "light" and would flip a dark visitor.
 */
function FollowSystemSync() {
  const { theme, setTheme } = useTheme()
  const following = useFollowSystem()

  useEffect(() => {
    if (!following || !theme) return
    const query = window.matchMedia(darkSchemeQuery)
    const apply = () => {
      if (readStorageItem(followSystemKey) !== "1") return
      const next = query.matches ? "dark" : "light"
      if (parseTheme(theme).mode !== next) {
        setTheme(`${defaultThemeBase}-${next}`)
      }
    }
    apply()
    query.addEventListener("change", apply)
    return () => {
      query.removeEventListener("change", apply)
    }
  }, [following, theme, setTheme])

  return null
}
