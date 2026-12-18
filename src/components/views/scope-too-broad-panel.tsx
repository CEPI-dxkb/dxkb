"use client";

import Link from "next/link";
import { useNarrowingTaxa } from "@/hooks/views/use-narrowing-taxa";
import type { JoinTooBroadDetails } from "@/lib/data-api/join-too-broad";
import { formatInteger } from "@/lib/number-format";
import type { NarrowingTaxon } from "@/lib/taxon-view/narrowing-taxa";
import { overviewTabHref, taxonomyHref } from "@/lib/views/hrefs";
import { CollectionErrorPanel } from "./collection-error-panel";

interface ScopeTooBroadPanelProps {
  message: string;
  details: JoinTooBroadDetails;
  error: unknown;
  tab?: string;
}

function TaxonCount({ genomes }: { genomes: number }) {
  return (
    <span className="text-muted-foreground">({formatInteger(genomes)})</span>
  );
}

function TaxonList({
  label,
  taxa,
  tab,
}: {
  label: string;
  taxa: NarrowingTaxon[];
  tab: string | undefined;
}) {
  return (
    <div className="mt-2">
      <p className="font-medium">{label}</p>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {taxa.map((taxon) => (
          <li key={taxon.taxonId}>
            {tab ? (
              <Link
                className="text-link hover:underline"
                href={overviewTabHref(taxonomyHref(taxon.taxonId), tab)}
              >
                {taxon.taxonName}
              </Link>
            ) : (
              taxon.taxonName
            )}{" "}
            <TaxonCount genomes={taxon.genomes} />
            {tab ? null : " narrow further"}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScopeTooBroadPanel({
  message,
  details,
  error,
  tab,
}: ScopeTooBroadPanelProps) {
  const { data } = useNarrowingTaxa(
    tab ? details.taxonId : undefined,
    details.limit,
  );

  return (
    <CollectionErrorPanel
      tone="notice"
      title="Too many genomes for this table"
      message={message}
      error={error}
    >
      {data && data.selectable.length > 0 ? (
        <TaxonList
          label="Narrow to one of these:"
          taxa={data.selectable}
          tab={tab}
        />
      ) : null}
      {data && data.tooLarge.length > 0 ? (
        <TaxonList
          label="Still too large — these need narrowing further:"
          taxa={data.tooLarge}
          tab={undefined}
        />
      ) : null}
    </CollectionErrorPanel>
  );
}
