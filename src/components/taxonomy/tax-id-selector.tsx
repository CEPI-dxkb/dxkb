"use client";

import { useState } from "react";
import { apiGet } from "@/lib/api/client";
import { TaxonomyLookupInput } from "@/components/taxonomy/taxonomy-lookup-input";
import { TaxonomyItem, TaxonomySelectorProps } from "@/types";

interface TaxIDSelectorProps extends TaxonomySelectorProps {
  id?: string;
  /** The form field's error, shown under the input; a failed search shows instead while nothing is picked. */
  fieldError?: string | null;
}

async function searchTaxonById(
  query: string,
  signal?: AbortSignal,
): Promise<TaxonomyItem[]> {
  const searchQuery = `taxon_id:${query.trim()}`;
  const params = new URLSearchParams();
  params.append("q", searchQuery);
  params.append("fl", "taxon_id,taxon_name");
  params.append("sort", "taxon_id asc");

  const docs = await apiGet<
    (Omit<TaxonomyItem, "taxon_id"> & { taxon_id: number | string })[]
  >(`/api/services/taxonomy?${params.toString()}`, undefined, {
    headers: { Accept: "application/json" },
    signal,
  });
  return docs.map((doc) => ({ ...doc, taxon_id: Number(doc.taxon_id) }));
}

export function TaxIDSelector({
  id,
  value,
  onChange,
  placeholder = "NCBI Taxonomy ID",
  required = false,
  className,
  fieldError = null,
}: TaxIDSelectorProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState(
    value ? String(value.taxon_id) : "",
  );

  const [prevValue, setPrevValue] = useState(value);
  if (prevValue !== value) {
    setPrevValue(value);
    if (value && String(value.taxon_id) !== searchQuery) {
      setSearchQuery(String(value.taxon_id));
    } else if (
      !value &&
      prevValue &&
      searchQuery === String(prevValue.taxon_id)
    ) {
      setSearchQuery("");
    }
  }

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    setShowDropdown(query.length > 0);
    if (query.trim() !== String(value?.taxon_id ?? "")) {
      onChange?.(null);
    }
  };

  const handleSelect = (item: TaxonomyItem) => {
    onChange?.(item);
    setShowDropdown(false);
    setSearchQuery(String(item.taxon_id));
  };

  return (
    <TaxonomyLookupInput
      id={id}
      className={className}
      placeholder={placeholder}
      queryKey="taxonomy-search-id"
      search={searchTaxonById}
      searchQuery={searchQuery}
      onSearchChange={handleSearchChange}
      showDropdown={showDropdown}
      setShowDropdown={setShowDropdown}
      hasValue={!!value}
      required={required}
      fieldError={fieldError}
      requiredMessage="NCBI Tax ID is required."
      emptyMessage={
        searchQuery
          ? `No taxonomy found for ID: ${searchQuery}`
          : "No results found"
      }
      renderPrimary={(item) => item.taxon_name}
      renderSecondary={(item) => String(item.taxon_id)}
      onSelect={handleSelect}
    />
  );
}
