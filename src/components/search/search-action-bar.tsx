"use client";

import type { ReactNode, RefObject } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RailTile } from "@/components/shared/grid/action-rail";
import {
  searchActionDisabledReason,
  visibleSearchActions,
  type SearchActionId,
} from "./search-action-policy";

// Re-exported because this module is the action bar's public face; the policy
// lives in `search-action-policy.ts`, shared with the test fake.
export { notReady, type SearchActionId } from "./search-action-policy";

export interface SearchActionBarProps {
  selectedCount: number;
  searchType: string;
  disabledActions?: Partial<Record<SearchActionId, string>>;
  enabledActions?: readonly SearchActionId[];
  loadingActionIds?: SearchActionId[];
  /**
   * Tiles whose dialog is still loading its chunk: they show a spinner and stay
   * usable (`aria-busy`), so a cold first open is not a dead press.
   */
  busyActionIds?: readonly SearchActionId[];
  actionPopovers?: Partial<Record<SearchActionId, ReactNode>>;
  /**
   * Refs to the buttons that dispatch `onAction`, so a dialog an action opens can
   * hand focus back to its button on close (`finalFocus`). They attach to the
   * tile itself, also where it is a popover trigger. A loading tile is
   * `aria-disabled` and stays focusable, so focus is still on it when the
   * dialog closes.
   */
  actionRefs?: Partial<
    Record<SearchActionId, RefObject<HTMLButtonElement | null>>
  >;
  onAction?: (actionId: SearchActionId) => void;
  /**
   * Called when the pointer enters a tile or it takes focus, before any press,
   * so a caller can start loading what the action opens. Never called for a
   * blocked tile (one with a disabled reason).
   */
  onActionIntent?: (actionId: SearchActionId) => void;
}

export function SearchActionBar({
  selectedCount,
  searchType,
  disabledActions,
  enabledActions,
  loadingActionIds,
  busyActionIds,
  actionPopovers,
  actionRefs,
  onAction,
  onActionIntent,
}: SearchActionBarProps) {
  const visibleActions = visibleSearchActions({ searchType, enabledActions });

  const isLoading = (actionId: SearchActionId) =>
    loadingActionIds?.includes(actionId) ?? false;

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-1 max-md:flex-row">
        {visibleActions.map((action) => {
          const renderKey = action.configKey ?? action.id;
          const loading = isLoading(action.id);
          const disabledReason = searchActionDisabledReason(action, {
            selectedCount,
            disabledActions,
            enabledActions,
          });
          const popoverContent = actionPopovers?.[action.id];
          // A blocked tile cannot open what its action loads, so hovering or
          // focusing it starts nothing.
          const intent =
            disabledReason === null
              ? () => {
                  onActionIntent?.(action.id);
                }
              : undefined;
          const tileProps = {
            onPointerEnter: intent,
            onFocus: intent,
            label: action.label,
            labelBreak: action.labelBreak,
            loading,
            busy: busyActionIds?.includes(action.id) ?? false,
            ...(action.letter === undefined
              ? { icon: action.icon }
              : { letter: action.letter }),
          };

          if (popoverContent && disabledReason === null) {
            return (
              <Popover key={renderKey}>
                <PopoverTrigger
                  render={
                    <RailTile
                      ref={actionRefs?.[action.id]}
                      {...tileProps}
                      disabledReason={null}
                    />
                  }
                />
                <PopoverContent side="left" align="center">
                  {popoverContent}
                </PopoverContent>
              </Popover>
            );
          }

          return (
            <RailTile
              key={renderKey}
              ref={actionRefs?.[action.id]}
              {...tileProps}
              disabledReason={disabledReason}
              onClick={() => {
                onAction?.(action.id);
              }}
            />
          );
        })}
      </div>
    </TooltipProvider>
  );
}
