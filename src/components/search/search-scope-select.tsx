"use client";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { searchTypes } from "@/constants/search-info";

export interface SearchScopeSelectProps {
  id: string;
  size: "default" | "lg";
  value: string;
  onValueChange: (value: string) => void;
  defaultOpen?: boolean;
}

const searchTypeItems = searchTypes.map((option) => ({
  value: option.id,
  label: option.typeTitle,
}));

export function SearchScopeSelect({
  id,
  size,
  value,
  onValueChange,
  defaultOpen = false,
}: SearchScopeSelectProps) {
  return (
    <Select
      defaultOpen={defaultOpen}
      items={searchTypeItems}
      value={value}
      onValueChange={(nextValue) => {
        onValueChange(nextValue ?? "everything");
      }}
    >
      <SelectTrigger
        id={id}
        aria-label="Search type"
        variant={size === "lg" ? "segment-start-lg" : "segment-start"}
        className="min-w-30"
      >
        <SelectValue aria-label="Search type" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {searchTypes.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.typeTitle}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
