"use client";

import { useStorageItem } from "@/hooks/use-storage-item";
import { writeStorageItem } from "@/lib/browser-storage";
import {
  darkSchemeQuery,
  followSystemKey,
  type ThemeMode,
} from "@/styles/themes";

export function useFollowSystem(): boolean {
  return useStorageItem(followSystemKey) === "1";
}

export function setFollowSystem(follow: boolean): void {
  writeStorageItem(followSystemKey, follow ? "1" : "0");
}

export function readSystemMode(): ThemeMode {
  return window.matchMedia(darkSchemeQuery).matches ? "dark" : "light";
}
