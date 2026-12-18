"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";

export interface CreateNamedDialogProps {
  noun: "Folder" | "Workspace";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rejection keeps the dialog open with the reason. */
  onCreate: (name: string) => Promise<void>;
  isCreating: boolean;
}

// State lives inside the form so closing the dialog unmounts it and a reopen starts fresh.
function CreateNamedForm({
  noun,
  onOpenChange,
  onCreate,
  isCreating,
}: Omit<CreateNamedDialogProps, "open">) {
  const [value, setValue] = React.useState("");
  const [createError, setCreateError] = React.useState<string | null>(null);
  const lowerNoun = noun.toLowerCase();

  const handleCreate = async () => {
    const name = value.trim();
    if (!name || isCreating) return;
    setCreateError(null);
    try {
      await onCreate(name);
      onOpenChange(false);
    } catch (err) {
      // Stay open with the typed name; the handler's toast covers a dialog closed while
      // pending.
      setCreateError(
        `Couldn't create ${lowerNoun} "${name}": ${workspaceErrorMessage(err, "the workspace service returned an error.")}`,
      );
    }
  };

  const canCreate = value.trim().length > 0 && !isCreating;
  const inputId = `create-${lowerNoun}-input`;

  return (
    <>
      <DialogTitle className="text-start">Create {noun}</DialogTitle>
      <div className="flex flex-col gap-2 py-2">
        <label
          className="text-xs font-medium text-muted-foreground"
          htmlFor={inputId}
        >
          {noun} name
        </label>
        <Input
          id={inputId}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setCreateError(null);
          }}
          placeholder={`My ${noun}`}
          disabled={isCreating}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (canCreate) void handleCreate();
            }
          }}
        />
        {createError && (
          <Alert variant="destructive" size="sm">
            <AlertDescription>{createError}</AlertDescription>
          </Alert>
        )}
      </div>
      <DialogFooter showCloseButton={false}>
        <Button
          variant="outline"
          onClick={() => {
            onOpenChange(false);
          }}
          disabled={isCreating}
        >
          Cancel
        </Button>
        <Button
          onClick={() => {
            void handleCreate();
          }}
          disabled={!canCreate}
        >
          {isCreating ? (
            <>
              <Spinner aria-hidden className="mr-2 size-3.5 shrink-0" />
              Creating…
            </>
          ) : (
            `Create ${noun}`
          )}
        </Button>
      </DialogFooter>
    </>
  );
}

export function CreateNamedDialog({
  open,
  ...formProps
}: CreateNamedDialogProps) {
  return (
    <Dialog open={open} onOpenChange={formProps.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <CreateNamedForm {...formProps} />
      </DialogContent>
    </Dialog>
  );
}
