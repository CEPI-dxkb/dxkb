"use client";

import type { RefObject } from "react";
import { useQuery } from "@tanstack/react-query";

import { MobileSheetNavigation } from "@/components/navbars/mobile-sheet-navigation";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useRetryKeepingError } from "@/components/views/use-retry-keeping-error";
import { useRecentWorkspaceFolders } from "@/hooks/use-recent-workspace-folders";
import { workspaceFavoritesQuery } from "@/lib/services/workspace/favorites-query";

interface MobileNavSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAuthenticated: boolean;
  wsUsername: string;
  finalFocus: RefObject<HTMLButtonElement | null>;
}

/**
 * Loaded on first tap of the mobile menu button so Sheet (`@base-ui/react/dialog`),
 * workspace favorites/recents hooks, and the mobile navigation sections stay out
 * of every route's initial bundle.
 */
export function MobileNavSheet({
  open,
  onOpenChange,
  isAuthenticated,
  wsUsername,
  finalFocus,
}: MobileNavSheetProps) {
  const favorites = useQuery({
    ...workspaceFavoritesQuery(wsUsername),
    enabled: isAuthenticated && !!wsUsername && open,
  });
  const favoritesRetry = useRetryKeepingError(favorites, wsUsername);

  const recentFolders = useRecentWorkspaceFolders(
    isAuthenticated ? wsUsername : undefined,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-[85vw] max-w-md overflow-y-auto"
        finalFocus={finalFocus}
      >
        <SheetTitle className="sr-only">Mobile Navigation Menu</SheetTitle>

        <MobileSheetNavigation
          favoritePaths={favorites.data ?? []}
          favoritesLoading={favorites.isLoading}
          favoritesError={favoritesRetry.error}
          favoritesRetrying={favoritesRetry.retrying}
          onRetryFavorites={favoritesRetry.retry}
          isAuthenticated={isAuthenticated}
          recentFolders={recentFolders}
          wsUsername={wsUsername}
        />
      </SheetContent>
    </Sheet>
  );
}
