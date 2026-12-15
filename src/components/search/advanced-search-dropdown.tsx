"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import {
  advancedSearchTypes,
  advancedSearchHref,
} from "@/constants/search-info";

interface AdvancedSearchDropdownProps {
  className?: string;
  /**
   * Shows an icon in place of the label while the nearest `@container` ancestor is
   * narrower than `@md`. Only meaningful under such a container: with none, the
   * label would never show, so leave it off elsewhere.
   */
  collapsible?: boolean;
}

export function AdvancedSearchDropdown({
  className,
  collapsible = false,
}: AdvancedSearchDropdownProps) {
  const router = useRouter();

  return (
    <DropdownMenu>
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
          {advancedSearchTypes.map((type) => (
            <DropdownMenuItem
              key={type.id}
              onClick={() => { router.push(advancedSearchHref(type.id)); }}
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
