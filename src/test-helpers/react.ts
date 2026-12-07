import {
  QueryClient,
  QueryClientProvider,
  type QueryKey,
} from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import type { AuthUser } from "@/lib/auth/types";
import {
  defaultUiPreferences,
  type UiPreferences,
} from "@/lib/ui-preferences/definitions";
import { UiPreferencesProvider } from "@/lib/ui-preferences/provider";

export const testAuthUser: AuthUser = {
  id: "testuser",
  username: "testuser",
  email: "test@example.com",
  email_verified: true,
};

/** A `QueryClientProvider` wrapper (`retry: false`) and the client it provides, for a test that seeds or inspects the cache. */
export function createQueryClientHarness() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      children,
    );
  }
  return { queryClient, wrapper: Wrapper };
}

export function createQueryClientWrapper() {
  return createQueryClientHarness().wrapper;
}

/** The polling interval of the first query whose key starts with `queryKey`, evaluating `refetchInterval` against its current state. */
export function nextRefetchInterval(
  queryClient: QueryClient,
  queryKey: QueryKey,
) {
  const query = queryClient.getQueryCache().find({ queryKey, exact: false });
  const refetchInterval = query?.observers[0]?.options.refetchInterval;
  return typeof refetchInterval === "function" && query
    ? refetchInterval(query)
    : refetchInterval;
}

export function createUiPreferencesWrapper(
  overrides: Partial<UiPreferences> = {},
) {
  const initialPreferences = { ...defaultUiPreferences, ...overrides };
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      UiPreferencesProvider,
      { initialPreferences },
      children,
    );
  };
}
