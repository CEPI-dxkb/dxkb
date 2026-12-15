import type { ElementType } from "react";
import { workspaceTypeKind } from "@/lib/services/workspace/type-names";
import {
  WorkspaceItemIcon,
  type FolderIconVariant,
} from "./workspace-item-icon";

interface WorkspaceTypeChipProps {
  /** The item's type, which picks the icon and the chip's colour (`workspaceTypeKind`). */
  type?: string;
  /** A folder's icon (public, shared, favorite), as `WorkspaceItemIcon` draws it. */
  variant?: FolderIconVariant;
  /** Drawn in place of the type's icon, in the neutral colours (a special row's). */
  icon?: ElementType<{ className?: string }>;
}

/**
 * The Workspace list's type icon in a tinted chip: the icon in its kind's `--file-*` colour on a
 * 12% tint of it, or muted on a faint foreground tint for the `neutral` kind and a given `icon`.
 * Decoration only (`aria-hidden`): the row reads the item's name. theme-contrast.test.ts reads
 * the tint shares from this file.
 */
export function WorkspaceTypeChip({
  type = "",
  variant,
  icon: Icon,
}: WorkspaceTypeChipProps) {
  return (
    <span
      aria-hidden
      data-kind={Icon ? "neutral" : workspaceTypeKind(type)}
      className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground/6 text-grid-muted-foreground data-[kind=alignment]:bg-file-alignment/12 data-[kind=alignment]:text-file-alignment data-[kind=folder]:bg-file-folder/12 data-[kind=folder]:text-file-folder data-[kind=group]:bg-file-group/12 data-[kind=group]:text-file-group data-[kind=job]:bg-file-job/12 data-[kind=job]:text-file-job data-[kind=sequence]:bg-file-sequence/12 data-[kind=sequence]:text-file-sequence data-[kind=structure]:bg-file-structure/12 data-[kind=structure]:text-file-structure"
    >
      {Icon ? (
        <Icon className="size-4 shrink-0" />
      ) : (
        <WorkspaceItemIcon
          type={type}
          variant={variant}
          className="text-current"
        />
      )}
    </span>
  );
}
