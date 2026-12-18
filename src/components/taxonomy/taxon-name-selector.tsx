"use client";

import { useState } from "react";
import { apiGet } from "@/lib/api/client";
import { TaxonomyLookupInput } from "@/components/taxonomy/taxonomy-lookup-input";
import { TaxonomyItem, TaxonomySelectorProps } from "@/types";

interface TaxonNameSelectorProps extends TaxonomySelectorProps {
  /** The form field's error, shown under the input; a failed search shows instead while nothing is picked. */
  fieldError?: string | null;
}

const rankList = [
  "species",
  "no rank",
  "genus",
  "subspecies",
  "family",
  "order",
  "class",
  "phylum",
  "species group",
  "suborder",
  "varietas",
  "species subgroup",
  "subclass",
  "subgenus",
  "forma",
  "superphylum",
  "superkingdom",
  "tribe",
  "subfamily",
  "subphylum",
];

const boostQuery = [
  "taxon_rank:superkingdom^7000000",
  "taxon_rank:phylum^6000000",
  "taxon_rank:class^5000000",
  "taxon_rank:order^4000000",
  "taxon_rank:family^3000000",
  "taxon_rank:genus^2000000",
  "taxon_rank:species^1000000",
  "taxon_rank:*",
];

function buildSolrQuery(query: string): string {
  const qString = query.replace(/\(|\)|\.|\*|\||\[|\]/g, "");

  let cleanQuery = qString;

  rankList.forEach((rank) => {
    const re = new RegExp(`(\\b)${rank}(\\b)`, "gi");
    const newQuery = cleanQuery.replace(re, "");
    if (newQuery !== cleanQuery) {
      cleanQuery = newQuery.trim();
    }
  });

  let searchQuery = cleanQuery;
  if (cleanQuery) {
    const queryParts = cleanQuery.split(/[ ,]+/);
    searchQuery = `((taxon_name:*${queryParts.join("*")}*) OR (taxon_name:${queryParts.join(" ")}))`;
  }

  searchQuery += ` AND (${boostQuery.join(" OR ")})`;

  const params = new URLSearchParams();

  params.append("q", searchQuery);
  params.append("fl", "taxon_name,taxon_id,taxon_rank,lineage_names,division");
  params.append("qf", "taxon_name");

  return params.toString();
}

async function searchTaxonByName(
  query: string,
  signal?: AbortSignal,
): Promise<TaxonomyItem[]> {
  const queryParams = buildSolrQuery(query.trim());

  return apiGet<TaxonomyItem[]>(
    `/api/services/taxonomy?${queryParams}`,
    undefined,
    {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/solrquery+x-www-form-urlencoded",
      },
      signal,
    },
  );
}

export function TaxonNameSelector({
  value,
  onChange,
  placeholder = "e.g. Bacillus cereus",
  required = false,
  className,
  fieldError = null,
}: TaxonNameSelectorProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState(value?.taxon_name || "");
  const [prevValue, setPrevValue] = useState<TaxonomyItem | null>(
    value || null,
  );

  const handleSearchChange = (newValue: string) => {
    setSearchQuery(newValue);
    setShowDropdown(newValue.length > 0);
    if (newValue.trim() === "") {
      onChange?.(null);
    } else if (value && newValue !== value.taxon_name) {
      onChange?.(null);
    }
  };

  const handleSelect = (item: TaxonomyItem) => {
    onChange?.(item);
    setShowDropdown(false);
    setSearchQuery(item.taxon_name);
  };

  // Stores previous props in state to avoid refs-during-render and setState-in-effect lint errors.
  if (prevValue !== value) {
    setPrevValue(value || null);
    if (value && !showDropdown) {
      setSearchQuery(value.taxon_name);
    } else if (
      !value &&
      prevValue &&
      searchQuery === prevValue.taxon_name
    ) {
      // Cleared from outside (the Taxonomy ID box, a form reset): drop the stale name; typed text differs, so it stays.
      setSearchQuery("");
    }
  }

  return (
    <TaxonomyLookupInput
      className={className}
      placeholder={placeholder}
      queryKey="taxonomy-search-name"
      search={searchTaxonByName}
      searchQuery={searchQuery}
      onSearchChange={handleSearchChange}
      showDropdown={showDropdown}
      setShowDropdown={setShowDropdown}
      hasValue={!!value}
      required={required}
      fieldError={fieldError}
      requiredMessage="Taxonomy Name must be provided."
      emptyMessage={
        searchQuery
          ? `No taxonomy found for: ${searchQuery}`
          : "No results found"
      }
      renderPrimary={(item) =>
        `[${item.taxon_rank || "unknown"}] ${item.taxon_name}`
      }
      // Plain text, so the dot has one space on each side and the line still truncates.
      renderSecondary={(item) =>
        `ID: ${String(item.taxon_id)}${item.division ? ` • ${item.division}` : ""}`
      }
      onSelect={handleSelect}
    />
  );
}
