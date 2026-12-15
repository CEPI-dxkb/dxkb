import type { KeyboardEvent } from "react";
import { ChevronRight, Lock } from "lucide-react";
import {
  WorkspaceItemIcon,
  type FolderIconVariant,
} from "@/components/workspace/workspace-item-icon";
import { formatFileSize, formatOwner } from "@/lib/services/workspace/helpers";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  isPickerItemNavigable,
  type PickerTarget,
} from "@/lib/services/workspace/picker-views";
import { gridRowAttributes } from "@/lib/grid/row-attributes";
import { cn } from "@/lib/utils";

interface FolderPickerRowProps {
  item: WorkspaceItem;
  target: PickerTarget;
  rowKey: string;
  interactive: boolean;
  index: number;
  /** The row's place in its column, which sets the stripe. */
  rowIndex: number;
  folderVariant: FolderIconVariant;
  showOwner: boolean;
  isSelected: boolean;
  isActive: boolean;
  isTabStop: boolean;
  isWritable: boolean;
  isUsable: boolean;
  onSelect: () => void;
  onCommit: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}

export function FolderPickerRow({
  item,
  target,
  rowKey,
  interactive,
  index,
  rowIndex,
  folderVariant,
  showOwner,
  isSelected,
  isActive,
  isTabStop,
  isWritable,
  isUsable,
  onSelect,
  onCommit,
  onKeyDown,
}: FolderPickerRowProps) {
  const navigable = isPickerItemNavigable(item, target);
  return (
    <div
      role="option"
      aria-selected={isSelected}
      aria-disabled={interactive ? undefined : true}
      tabIndex={interactive ? (isTabStop ? 0 : -1) : undefined}
      data-picker-row=""
      data-picker-col={index}
      data-picker-path={rowKey}
      {...gridRowAttributes({
        index: rowIndex,
        selected: isActive,
        active: isActive,
      })}
      // A path row (the open folder in a parent column) is not the selection: a neutral fill of its
      // own (`--grid-open`), which reads apart from the stripe and stays put under the pointer.
      data-open={isSelected && !isActive ? "true" : undefined}
      title={item.path}
      onClick={interactive ? onSelect : undefined}
      onDoubleClick={interactive ? onCommit : undefined}
      onKeyDown={interactive ? onKeyDown : undefined}
      className={cn(
        "relative flex h-(--grid-row-h) shrink-0 items-center gap-2 border-b bg-card px-2 text-sm outline-none select-none after:absolute after:inset-y-0 after:left-0 after:w-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[active=true]:after:bg-grid-active data-[open=true]:bg-grid-open data-[parity=odd]:bg-grid-stripe data-[open=true]:data-[parity=odd]:bg-grid-open data-[selected=true]:border-grid-selected-divider data-[selected=true]:bg-grid-selected data-[selected=true]:data-[parity=odd]:bg-grid-selected-stripe",
        !interactive && "text-grid-muted-foreground",
        interactive &&
          "hover:bg-grid-hover data-[open=true]:hover:bg-grid-open data-[parity=odd]:hover:bg-grid-hover data-[open=true]:data-[parity=odd]:hover:bg-grid-open data-[selected=true]:hover:bg-grid-selected-stripe",
        interactive && !isSelected && !isUsable && "text-grid-muted-foreground",
      )}
    >
      <WorkspaceItemIcon type={item.type} variant={folderVariant} />
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      {showOwner ? (
        <span
          className="max-w-20 shrink-0 truncate text-2xs text-grid-muted-foreground"
        >
          {formatOwner(item.ownerId ?? "")}
        </span>
      ) : null}
      {!navigable && item.size > 0 ? (
        <span className="shrink-0 text-2xs text-grid-muted-foreground tabular-nums">
          {formatFileSize(item.size)}
        </span>
      ) : null}
      {target.kind === "folder" && navigable && !isWritable ? (
        <>
          <Lock
            aria-hidden
            className="size-3 shrink-0 text-grid-muted-foreground"
          />
          <span className="sr-only">(read-only)</span>
        </>
      ) : null}
      {navigable ? (
        <ChevronRight
          aria-hidden
          className="size-3.5 shrink-0 text-grid-muted-foreground"
        />
      ) : null}
    </div>
  );
}
