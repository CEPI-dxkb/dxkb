"use client";

import { createContext, useContext, type ReactNode } from "react";

interface DownloadNameScope {
  /** What every table below is scoped to, as free text: a taxon name, `genome-511145.12`. */
  subject?: string;
}

/** Empty by default, so a collection outside any provider (a top-level list) names itself without a subject. */
const DownloadNameScopeContext = createContext<DownloadNameScope>({});

interface DownloadNameScopeProviderProps {
  subject?: string;
  children: ReactNode;
}

/**
 * Gives the table downloads below the page's subject, which
 * `collectionDownloadFileNameBase` puts after the label
 * (`genomes_escherichia-coli`). Provided by the shells that know it
 * (`OrganismLandingShell`, `EntityViewShell`); a nested provider wins.
 */
export function DownloadNameScopeProvider({
  subject,
  children,
}: DownloadNameScopeProviderProps) {
  return (
    <DownloadNameScopeContext.Provider value={{ subject }}>
      {children}
    </DownloadNameScopeContext.Provider>
  );
}

export function useDownloadNameScope(): DownloadNameScope {
  return useContext(DownloadNameScopeContext);
}
