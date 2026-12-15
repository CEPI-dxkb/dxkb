"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  advancedSearchHref,
  advancedSearchTypes,
} from "@/constants/search-info";

export interface AdvancedSearchMenuProps {
  className?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  keyboardOpen?: boolean;
}

export function AdvancedSearchMenu({
  className,
  collapsible = false,
  defaultOpen = false,
  keyboardOpen = false,
}: AdvancedSearchMenuProps) {
  const router = useRouter();
  const firstItemRef = useRef<HTMLDivElement>(null);
  const shouldFocusFirstItemRef = useRef(defaultOpen && keyboardOpen);

  useEffect(() => {
    if (!shouldFocusFirstItemRef.current) return;

    const frameId = requestAnimationFrame(() => {
      if (!shouldFocusFirstItemRef.current) return;
      shouldFocusFirstItemRef.current = false;
      firstItemRef.current?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <DropdownMenu
      defaultOpen={defaultOpen}
      onOpenChange={(open) => {
        if (!open) {
          shouldFocusFirstItemRef.current = false;
        }
      }}
    >
      <DropdownMenuTrigger
        variant="button"
        className={className}
        title={collapsible ? "Advanced Search" : undefined}
      >
        {collapsible && (
          <SlidersHorizontal className="size-4 @md:hidden" aria-hidden />
        )}
        {collapsible ? (
          <span className="sr-only @md:not-sr-only">Advanced Search</span>
        ) : (
          "Advanced Search"
        )}
        <ChevronDown className="size-3.5 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>Advanced Search</DropdownMenuLabel>
          {advancedSearchTypes.map((type, index) => (
            <DropdownMenuItem
              key={type.id}
              ref={index === 0 ? firstItemRef : undefined}
              onClick={() => {
                router.push(advancedSearchHref(type.id));
              }}
            >
              {type.typeTitle}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {/* A named search (its own page, from the legacy "Influenza Search"), not a data type: set apart, and a real link. */}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/advanced-search/influenza" />}>
          Influenza
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
