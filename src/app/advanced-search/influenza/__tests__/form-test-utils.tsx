import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Mock } from "vitest";

import { mapFluOptions, type FluOptionKey, type FluOptions } from "@/lib/influenza-search/option-lists";

import { InfluenzaSearch } from "../influenza-search";

/** What the one list that fails shows under its control. */
export const seasonError = "Season list failed to load: the Data API did not respond.";

/** The one value the mocked hook gives `key`'s list, so a control that lists it reads the right list. */
export function optionValue(key: FluOptionKey): string {
  return `${key} value`;
}

/**
 * Every list settled, with one value of its own (its count is 1) and, for
 * `season`, a failure. The page's tests mock `useInfluenzaOptions` with this;
 * the hook has its own MSW tests (`use-influenza-options.test.tsx`).
 */
export function distinctOptions(): FluOptions {
  return mapFluOptions((key) => ({
    options: [{ value: optionValue(key), count: 1 }],
    isLoading: false,
    error: key === "season" ? seasonError : null,
  }));
}

/**
 * Renders the form at a clean address. The form keeps its state in the address
 * (`#fluSearch=`, `useInfluenzaHash`) and jsdom keeps the address from one test
 * to the next, so without this a test would restore what the one before it wrote.
 */
export function renderForm() {
  window.history.replaceState(null, "", "/");
  const user = userEvent.setup();
  render(<InfluenzaSearch />);
  return user;
}

/** Each chip row selects differently, so each has its own roles: toggle buttons, a radio group, checkboxes. */
const chipRoles = {
  "Predefined search": { row: "group", chip: "button" },
  "Data Type": { row: "radiogroup", chip: "radio" },
  "Virus Type": { row: "group", chip: "checkbox" },
} as const;

/** The row of chips named `group` in the Search Type card. */
export function chipRow(group: keyof typeof chipRoles) {
  return screen.getByRole(chipRoles[group].row, { name: new RegExp(`^${group}`) });
}

/** A chip by its name: a preset is a toggle button, a data type a radio, a virus type a checkbox. */
export function chip(group: keyof typeof chipRoles, name: string) {
  return within(chipRow(group)).getByRole(chipRoles[group].chip, { name });
}

export function searchButton() {
  return screen.getByRole("button", { name: "Search" });
}

/** The `rql` of the one URL Search pushed, decoded; `list` is the list page it must open. */
export function pushedRql(push: Mock, list: "/genome" | "/feature" = "/genome"): string {
  expect(push).toHaveBeenCalledTimes(1);
  const href = String(push.mock.calls[0][0]);
  expect(href.startsWith(`${list}?rql=`)).toBe(true);
  return new URL(href, "http://localhost").searchParams.get("rql") ?? "";
}

/** What a control's list shows when it is opened: the options as written, with their counts. */
export async function listedOptions(user: ReturnType<typeof userEvent.setup>, control: HTMLElement): Promise<string[]> {
  await user.click(control);
  const listbox = await screen.findByRole("listbox");
  const names = within(listbox)
    .getAllByRole("option")
    .map((option) => option.textContent);
  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
  return names;
}

/**
 * Closes the open option list with Escape, as a keyboard user does. A pick in a
 * multi-select leaves its list open (up to 5 values can be chosen), and Base UI
 * hides the rest of the page from assistive tech meanwhile, so a step that
 * goes on to the Search or Reset button closes it first. (A single select
 * closes by itself after a pick.)
 */
export async function closeList(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
}

/** Tabs forward until `element` has focus, as a keyboard user does (no hover, no click). */
export async function tabTo(user: ReturnType<typeof userEvent.setup>, element: HTMLElement) {
  for (let presses = 0; presses < 120 && document.activeElement !== element; presses += 1) await user.tab();
  expect(document.activeElement).toBe(element);
}
