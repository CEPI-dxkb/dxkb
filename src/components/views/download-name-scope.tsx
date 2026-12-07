"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { DownloadNameInput } from "@/lib/views/download-name";

/**
 * The query of an outer list whose rows a table below lists data for (the
 * Genome list's related tabs): `ResourceCollection` merges these filters with
 * its own (its own value wins on a shared field) and names its downloads after
 * them all in field-name order, and takes the keyword and query flag only when
 * it has none of its own.
 */
export type DownloadNameOuterScope = Pick<
  DownloadNameInput,
  "filters" | "keyword" | "customQuery"
>;

interface DownloadNameScope {
  /** What every table below is scoped to, as free text: a taxon name, `genome-511145.12`. */
  subject?: string;
  outer?: DownloadNameOuterScope;
}

/** Empty by default, so a collection outside any provider (a top-level list) names itself without a subject. */
const DownloadNameScopeContext = createContext<DownloadNameScope>({});

interface DownloadNameScopeProviderProps {
  subject?: string;
  outer?: DownloadNameOuterScope;
  children: ReactNode;
}

function outerScopeKey(outer: DownloadNameOuterScope | undefined) {
  return outer ? JSON.stringify(outer) : undefined;
}

function parseOuterScopeKey(
  key: string | undefined,
): DownloadNameOuterScope | undefined {
  return key === undefined
    ? undefined
    : (JSON.parse(key) as DownloadNameOuterScope);
}

/**
 * Gives the table downloads below the page's subject, which
 * `collectionDownloadFileNameBase` puts after the label
 * (`genomes_escherichia-coli`), and an outer list's query (`outer`). Provided
 * by the shells that know the subject (`OrganismLandingShell`,
 * `EntityViewShell`) and by `GenomeCollection` around its related tabs; a
 * nested provider wins whole.
 */
export function DownloadNameScopeProvider({
  subject,
  outer,
  children,
}: DownloadNameScopeProviderProps) {
  // The value is keyed on the outer scope's content, not its identity: a caller
  // builds `outer` from a state object every server render makes anew with
  // equal filters, and a new context value re-renders every table below. The
  // memo is explicit so this holds without the compiler, which Vitest does not
  // run (download-name-scope.test.tsx counts the renders).
  const outerKey = outerScopeKey(outer);
  const value = useMemo(
    () => ({ subject, outer: parseOuterScopeKey(outerKey) }),
    [subject, outerKey],
  );
  return (
    <DownloadNameScopeContext.Provider value={value}>
      {children}
    </DownloadNameScopeContext.Provider>
  );
}

export function useDownloadNameScope(): DownloadNameScope {
  return useContext(DownloadNameScopeContext);
}
