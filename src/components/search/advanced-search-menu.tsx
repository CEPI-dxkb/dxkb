"use client";

import { useRouter } from "next/navigation";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  advancedSearchHref,
  advancedSearchTypes,
} from "@/constants/search-info";

export interface AdvancedSearchMenuProps {
  className?: string;
  collapsible?: boolean;
}

export function AdvancedSearchMenu({
  className,
  collapsible = false,
}: AdvancedSearchMenuProps) {
  const router = useRouter();

  return (
    <DropdownMenu defaultOpen>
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
              onClick={() => {
                router.push(advancedSearchHref(type.id));
              }}
            >
              {type.typeTitle}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
