"use client"

import type * as React from "react"
import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete"
import { CheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"

// Hand-written (shadcn has no autocomplete); the popup and item looks follow
// `select.tsx`.

const Autocomplete = AutocompletePrimitive.Root

function AutocompleteInputGroup({
  className,
  ...props
}: AutocompletePrimitive.InputGroup.Props) {
  return (
    <AutocompletePrimitive.InputGroup
      data-slot="autocomplete-input-group"
      className={cn("relative w-full", className)}
      {...props}
    />
  )
}

function AutocompleteInput(props: AutocompletePrimitive.Input.Props) {
  return <AutocompletePrimitive.Input data-slot="autocomplete-input" {...props} />
}

function AutocompleteTrigger(props: AutocompletePrimitive.Trigger.Props) {
  return (
    <AutocompletePrimitive.Trigger data-slot="autocomplete-trigger" {...props} />
  )
}

function AutocompleteContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  ...props
}: AutocompletePrimitive.Popup.Props &
  Pick<
    AutocompletePrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <AutocompletePrimitive.Portal>
      <AutocompletePrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        className="isolate z-50"
      >
        <AutocompletePrimitive.Popup
          data-slot="autocomplete-content"
          className={cn(
            "relative isolate z-50 max-h-(--available-height) w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2",
            className
          )}
          {...props}
        >
          {children}
        </AutocompletePrimitive.Popup>
      </AutocompletePrimitive.Positioner>
    </AutocompletePrimitive.Portal>
  )
}

function AutocompleteList({
  className,
  ...props
}: AutocompletePrimitive.List.Props) {
  return (
    <AutocompletePrimitive.List
      data-slot="autocomplete-list"
      className={cn("scroll-my-1 p-1 data-empty:p-0", className)}
      {...props}
    />
  )
}

function AutocompleteItem({
  className,
  ...props
}: AutocompletePrimitive.Item.Props) {
  return (
    <AutocompletePrimitive.Item
      data-slot="autocomplete-item"
      className={cn(
        "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground",
        className
      )}
      {...props}
    />
  )
}

/**
 * The box at the start of an item in a list that takes several choices: drawn
 * like `Checkbox`, checked or not. Decorative: the item carries the state as
 * `aria-checked`.
 */
function AutocompleteItemCheck({
  checked,
  className,
  ...props
}: React.ComponentProps<"span"> & { checked: boolean }) {
  return (
    <span
      aria-hidden
      data-slot="autocomplete-item-check"
      data-checked={checked || undefined}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-muted-foreground bg-background text-primary-foreground data-checked:border-primary data-checked:bg-primary dark:bg-input/30 dark:data-checked:bg-primary",
        className
      )}
      {...props}
    >
      {checked && <CheckIcon className="size-3.5" />}
    </span>
  )
}

/**
 * Stays mounted because Base UI announces its text politely, so put padding on
 * the children.
 */
function AutocompleteEmpty({
  className,
  ...props
}: AutocompletePrimitive.Empty.Props) {
  return (
    <AutocompletePrimitive.Empty
      data-slot="autocomplete-empty"
      className={cn("text-sm", className)}
      {...props}
    />
  )
}

/**
 * A polite live region inside the popup for a note about the list ("Showing
 * 100 of 3,365"). Like `AutocompleteEmpty`, keep it mounted and put the text
 * and its padding on the children.
 */
function AutocompleteStatus({
  className,
  ...props
}: AutocompletePrimitive.Status.Props) {
  return (
    <AutocompletePrimitive.Status
      data-slot="autocomplete-status"
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteStatus,
  AutocompleteInput,
  AutocompleteInputGroup,
  AutocompleteItem,
  AutocompleteItemCheck,
  AutocompleteList,
  AutocompleteTrigger,
}
