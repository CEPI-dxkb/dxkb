"use client";

import * as React from "react";
import type { RefObject } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { workspaceTypeOptions } from "@/lib/services/workspace/type-names";

export interface EditTypeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: WorkspaceItem | null;
  onConfirm: (newType: string) => void;
  isUpdating: boolean;
  /** Where focus goes when it closes: the rail tile that opened it. */
  finalFocus?: RefObject<HTMLElement | null>;
}

// State lives inside the form so closing the dialog unmounts it and a reopen starts fresh.
function EditTypeForm({
  item,
  onOpenChange,
  onConfirm,
  isUpdating,
}: {
  item: WorkspaceItem;
  onOpenChange: (open: boolean) => void;
  onConfirm: (newType: string) => void;
  isUpdating: boolean;
}) {
  const [selectedType, setSelectedType] = React.useState(item.type);

  const handleSave = () => {
    if (!selectedType.trim()) return;
    onConfirm(selectedType.trim());
    onOpenChange(false);
  };

  const canSave = selectedType.trim().length > 0 && !isUpdating;
  const options = workspaceTypeOptions(item.type);

  return (
    <>
      <DialogTitle>Change Object Type</DialogTitle>
      <div className="flex flex-col gap-2 py-2">
        <label
          className="text-xs font-medium text-muted-foreground"
          htmlFor="edit-type-select"
        >
          Select a new type…
        </label>
        <Select
          items={options}
          value={selectedType}
          onValueChange={(value) => {
            setSelectedType(value ?? "");
          }}
          disabled={isUpdating}
        >
          <SelectTrigger id="edit-type-select" className="w-full">
            <SelectValue placeholder="Select a new type…" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {options.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  title={option.value}
                >
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Changing type for: {item.name}
        </p>
      </div>
      <DialogFooter showCloseButton={false}>
        <Button
          variant="outline"
          onClick={() => {
            onOpenChange(false);
          }}
          disabled={isUpdating}
        >
          Cancel
        </Button>
        <Button onClick={handleSave} disabled={!canSave}>
          {isUpdating ? (
            <>
              <Spinner aria-hidden className="mr-2 size-3.5 shrink-0" />
              Saving…
            </>
          ) : (
            "Save"
          )}
        </Button>
      </DialogFooter>
    </>
  );
}

export function EditTypeDialog({
  open,
  onOpenChange,
  item,
  onConfirm,
  isUpdating,
  finalFocus,
}: EditTypeDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" finalFocus={finalFocus}>
        {item && (
          <EditTypeForm
            item={item}
            onOpenChange={onOpenChange}
            onConfirm={onConfirm}
            isUpdating={isUpdating}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
