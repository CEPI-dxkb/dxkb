"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useNarrowingTaxa } from "@/hooks/views/use-narrowing-taxa";
import {
  groupNarrowingTaxa,
  type NarrowingGroupId,
} from "@/lib/taxon-view/narrowing-display";
import { overviewTabHref } from "@/lib/views/hrefs";
import {
  ChooserFrame,
  ChooserSkeleton,
  InertRow,
  ListBody,
  ListHeader,
  RailEntry,
  TaxonRow,
  type RowProps,
} from "./scope-narrowing-parts";

interface ScopeNarrowingChooserProps {
  taxonId: string;
  limit: number;
  /** The taxon tab a picked taxon opens. */
  tab: string;
}

const nextKeys = new Set(["ArrowDown", "ArrowRight"]);
const previousKeys = new Set(["ArrowUp", "ArrowLeft"]);

function railStep(key: string): number {
  if (nextKeys.has(key)) return 1;
  if (previousKeys.has(key)) return -1;
  return 0;
}

function ChooserNote({ lead }: { lead: string }) {
  const pathname = usePathname();
  return (
    <p className="border-y border-border px-5 py-4 text-xs text-muted-foreground">
      {lead} Open the{" "}
      <Link
        href={overviewTabHref(pathname, "taxa-tree")}
        className="text-link hover:underline"
      >
        Taxa Tree
      </Link>{" "}
      to choose a more specific taxon.
    </p>
  );
}

/** Narrower taxa to open instead of a too-broad scope: a rail of groups beside one list, with the groups still over the limit listed but not openable. */
export function ScopeNarrowingChooser({
  taxonId,
  limit,
  tab,
}: ScopeNarrowingChooserProps) {
  const { data, isError } = useNarrowingTaxa(taxonId, limit);
  const [picked, setPicked] = useState<NarrowingGroupId | null>(null);
  const [cursor, setCursor] = useState(0);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const tabRefs = useRef<Partial<Record<NarrowingGroupId, HTMLButtonElement | null>>>({});
  const panelId = useId();

  if (isError) {
    return <ChooserNote lead="Suggestions could not be loaded." />;
  }
  if (!data) return <ChooserSkeleton />;

  const groups = groupNarrowingTaxa(data);
  if (groups.length === 0) {
    return <ChooserNote lead="No narrower viruses to suggest here." />;
  }
  const active = groups.find((group) => group.id === picked) ?? groups[0];
  const shown = active.taxa;
  const current = Math.min(cursor, Math.max(0, shown.length - 1));

  const focusItem = (index: number) => {
    setCursor(index);
    itemRefs.current[index]?.focus();
  };
  const pickGroup = (id: NarrowingGroupId, focusTab: boolean) => {
    setPicked(id);
    setCursor(0);
    if (focusTab) tabRefs.current[id]?.focus();
  };

  const onRailKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = railStep(event.key);
    if (step === 0) return;
    event.preventDefault();
    const index = groups.findIndex((group) => group.id === active.id);
    pickGroup(groups[(index + step + groups.length) % groups.length].id, true);
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const last = shown.length - 1;
    let next = -1;
    if (event.key === "ArrowDown") next = Math.min(last, current + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next >= 0) {
      event.preventDefault();
      event.stopPropagation();
      focusItem(next);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      tabRefs.current[active.id]?.focus();
    }
  };

  return (
    <ChooserFrame
      rail={
        <div
          role="tablist"
          aria-label="Suggestion groups"
          onKeyDown={onRailKeyDown}
          className="contents"
        >
          {groups.map((group) => (
            <RailEntry
              key={group.id}
              group={group}
              selected={group.id === active.id}
              panelId={panelId}
              setRef={(node) => {
                tabRefs.current[group.id] = node;
              }}
              onPick={() => {
                pickGroup(group.id, false);
              }}
            />
          ))}
        </div>
      }
    >
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${panelId}-${active.id}`}
      >
        <ListHeader group={active} />
        <ListBody>
          <ul onKeyDown={onListKeyDown} aria-label={active.label}>
            {shown.map((taxon, index) => {
              const rowProps: RowProps = {
                taxon,
                limit,
                focusable: index === current,
                setRef: (node) => {
                  itemRefs.current[index] = node;
                },
                onFocus: () => {
                  setCursor(index);
                },
              };
              return (
                <li key={taxon.taxonId}>
                  {active.id === "tooLarge" ? (
                    <InertRow {...rowProps} />
                  ) : (
                    <TaxonRow {...rowProps} tab={tab} />
                  )}
                </li>
              );
            })}
          </ul>
        </ListBody>
      </div>
    </ChooserFrame>
  );
}
