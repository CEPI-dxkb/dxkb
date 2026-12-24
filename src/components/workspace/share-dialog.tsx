"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { useQuery, type QueryObserverResult } from "@tanstack/react-query";
import { AlertCircle, Info } from "lucide-react";
import { RetryAlert } from "@/components/errors/retry-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useWorkspaceRepository } from "@/contexts/workspace-repository-context";
import { useDebouncedDraft } from "@/hooks/use-debounced-draft";
import { useUserSearch } from "@/hooks/use-user-search";
import { useAuth } from "@/lib/auth/provider";
import type {
  ListPermissionsResult,
  WorkspaceItem,
} from "@/lib/services/workspace/domain";
import { formatOwner } from "@/lib/services/workspace/helpers";
import {
  pathSegments,
  workspaceUsername,
} from "@/lib/services/workspace/path-utils";
import {
  diffShare,
  hasShareChanges,
  shareBlockedReason,
  splitPermissionEntries,
  type ShareChanges,
  type ShareDraft,
} from "@/lib/services/workspace/share-rules";
import { workspaceErrorMessage } from "@/lib/services/workspace/workspace-errors";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import {
  userSearchMinLength,
  type UserSearchHit,
} from "@/lib/users/user-search";
import { ShareMembersList, type AssignablePermission } from "./share-members-list";
import { useShareWorkspace } from "./use-share-workspace";

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: WorkspaceItem;
  /** Where focus goes when it closes: the rail tile that opened it. */
  finalFocus?: RefObject<HTMLElement | null>;
}

// The backend stores a username exactly as sent, so a member is always the `id@realm` a search returned.
function memberId(hit: UserSearchHit): string {
  return `${hit.id}@${hit.realm}`;
}

function hitLabel(hit: UserSearchHit): string {
  return [hit.firstName, hit.lastName].filter(Boolean).join(" ");
}

function hasMember(draft: ShareDraft, user: string): boolean {
  const key = user.toLowerCase();
  return draft.members.some((member) => member.user.toLowerCase() === key);
}

interface UserPickerProps {
  excluded: ReadonlySet<string>;
  onPick: (user: string) => void;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
}

function UserPicker({ excluded, onPick, disabled, inputRef }: UserPickerProps) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useDebouncedDraft(query, setQuery);
  const search = useUserSearch(query);
  const typed = text.trim();
  const settled = typed === query.trim();
  const hits = settled
    ? (search.data?.users ?? []).filter(
        (hit) => !excluded.has(memberId(hit).toLowerCase()),
      )
    : [];

  return (
    <div ref={rootRef} className="grid gap-1.5">
      <Label htmlFor={inputId}>Add people</Label>
      <Autocomplete
        items={hits}
        filter={null}
        itemToStringValue={memberId}
        value={text}
        onValueChange={(next, details) => {
          if (details.reason === "item-press") {
            onPick(next);
            setText("");
          } else {
            setText(next);
          }
        }}
        open={open}
        onOpenChange={setOpen}
        openOnInputClick
        disabled={disabled}
      >
        <AutocompleteInput
          ref={inputRef}
          id={inputId}
          // Base UI hides the page's labels while the list is open.
          aria-label="Add people"
          placeholder="Search by name or username"
          autoComplete="off"
          spellCheck={false}
          render={<Input />}
        />
        <AutocompleteContent>
          <AutocompleteEmpty>
            <SearchStatus
              typed={typed}
              settled={settled}
              search={search}
            />
          </AutocompleteEmpty>
          <AutocompleteList className="max-h-60 overflow-y-auto">
            {(hit: UserSearchHit) => (
              <AutocompleteItem key={memberId(hit)} value={hit}>
                <span className="truncate font-medium">
                  {formatOwner(memberId(hit))}
                </span>
                {hitLabel(hit) && (
                  <>
                    {" "}
                    <span className="truncate text-xs text-muted-foreground in-data-highlighted:text-accent-foreground">
                      {hitLabel(hit)}
                    </span>
                  </>
                )}
              </AutocompleteItem>
            )}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
      {settled && typed.length >= userSearchMinLength && search.error && (
        <RetryAlert
          size="sm"
          error={search.error}
          fallback="The user search did not answer."
          retrying={search.isFetching}
          onRetry={() => {
            // The Retry button leaves with the alert once the search answers, so the input takes its focus unless the user moved on meanwhile.
            void search.refetch().then((result) => {
              const active = document.activeElement;
              const movedOn =
                active !== null &&
                active !== document.body &&
                !rootRef.current?.contains(active);
              if (result.isError || movedOn) return;
              inputRef.current?.focus();
              setOpen(true);
            });
          }}
        />
      )}
    </div>
  );
}

function SearchStatus({
  typed,
  settled,
  search,
}: {
  typed: string;
  settled: boolean;
  search: ReturnType<typeof useUserSearch>;
}) {
  if (typed.length < userSearchMinLength) {
    return (
      <p className="p-3 text-muted-foreground">Type at least 2 characters</p>
    );
  }
  if (settled && search.error) {
    return <p className="p-3 text-destructive">The search failed.</p>;
  }
  if (!settled || search.data === undefined) {
    return <p className="p-3 text-muted-foreground">Searching…</p>;
  }
  return (
    <p className="p-3 text-muted-foreground">
      {search.data.users.length > 0
        ? "Everyone found already has access."
        : `No user matches “${typed}”.`}
    </p>
  );
}

interface ShareFormProps {
  item: WorkspaceItem;
  save: (changes: ShareChanges) => Promise<void>;
  isPending: boolean;
  onClose: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
}

// State lives inside the form so closing the dialog unmounts it and a reopen starts fresh.
function ShareForm({
  item,
  save,
  isPending,
  onClose,
  searchRef,
}: ShareFormProps) {
  const repository = useWorkspaceRepository("authenticated");
  const { user } = useAuth();
  const publicId = useId();
  const publicHintId = useId();
  const permissions = useQuery({
    queryKey: workspaceQueryKeys.permissions([item.path]),
    queryFn: () => repository.listPermissions([item.path]),
    staleTime: 0,
  });
  // The draft and the loaded state it started from: a refetch while editing must not turn into removals.
  const [edit, setEdit] = useState<{
    saved: ShareDraft;
    draft: ShareDraft;
  } | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const ownerId = item.ownerId ?? pathSegments(item.path).at(0) ?? "";
  const loaded = permissions.data
    ? splitPermissionEntries(permissions.data[item.path] ?? [], ownerId)
    : undefined;
  const saved = edit?.saved ?? loaded;
  const draft = edit?.draft ?? loaded;
  const changes = saved && draft ? diffShare(saved, draft) : null;
  const canSave =
    changes !== null && hasShareChanges(changes) && !isPending && !unconfirmed;
  const awaitingRecheck = unconfirmed && !permissions.error && !permissions.isFetching;

  // A failed save may still have been applied, so the next read becomes the baseline; the draft stays.
  const adoptRead = (read: QueryObserverResult<ListPermissionsResult>) => {
    if (read.status !== "success" || !Object.hasOwn(read.data, item.path)) return;
    const fresh = splitPermissionEntries(read.data[item.path] ?? [], ownerId);
    setEdit((current) => current && { saved: fresh, draft: current.draft });
    setUnconfirmed(false);
  };

  const update = (next: (current: ShareDraft) => ShareDraft) => {
    if (!saved || !draft) return;
    setEdit({ saved, draft: next(draft) });
    setSaveError(null);
  };

  const addMember = (member: string) => {
    if (!draft || hasMember(draft, member)) return;
    update((current) => ({
      ...current,
      members: [...current.members, { user: member, permission: "r" }],
    }));
    setAnnouncement(`${formatOwner(member)} added. Save to share.`);
  };

  const changePermission = (member: string, permission: AssignablePermission) => {
    if (draft?.members.some((entry) => entry.user === member && entry.permission === permission)) {
      return;
    }
    update((current) => ({
      ...current,
      members: current.members.map((entry) =>
        entry.user === member ? { ...entry, permission } : entry,
      ),
    }));
  };

  const removeMember = (member: string) => {
    update((current) => ({
      ...current,
      members: current.members.filter((entry) => entry.user !== member),
    }));
    setAnnouncement(`${formatOwner(member)} removed.`);
  };

  const handleSave = () => {
    if (!changes) return;
    setSaveError(null);
    void save(changes).then(onClose, (error: unknown) => {
      setSaveError(error);
      setUnconfirmed(true);
      void permissions.refetch({ cancelRefetch: false }).then(adoptRead);
    });
  };

  const excluded = new Set(
    [ownerId, workspaceUsername(user), ...(draft?.members ?? []).map((m) => m.user)]
      .filter(Boolean)
      .map((entry) => entry.toLowerCase()),
  );

  return (
    <>
      <DialogTitle>Share {item.name}</DialogTitle>
      <div className="-mx-1 grid min-h-0 gap-4 overflow-y-auto px-1 py-2">
        {(permissions.error || awaitingRecheck) && (
          <RetryAlert
            title={
              awaitingRecheck
                ? "Sharing may have changed"
                : draft === undefined
                  ? "Sharing could not be read"
                  : "Sharing could not be refreshed"
            }
            size={draft === undefined ? "default" : "sm"}
            message={
              awaitingRecheck
                ? "The last save may have been applied. Retry to read the current sharing before saving again."
                : workspaceErrorMessage(
                    permissions.error,
                    "The Workspace did not answer.",
                  )
            }
            retrying={permissions.isFetching}
            onRetry={() => {
              void permissions.refetch().then((read) => {
                if (unconfirmed) adoptRead(read);
              });
            }}
          />
        )}
        {draft === undefined && !permissions.error && (
          <div role="status" aria-label="Loading who has access" className="grid gap-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        )}
        {draft !== undefined && (
          <>
            <UserPicker
              excluded={excluded}
              onPick={addMember}
              disabled={isPending}
              inputRef={searchRef}
            />
            <ShareMembersList
              ownerId={ownerId}
              members={draft.members}
              onPermissionChange={changePermission}
              onRemove={removeMember}
              disabled={isPending}
              emptyFocus={searchRef}
            />
            <div className="flex items-start gap-3">
              <Switch
                id={publicId}
                checked={draft.isPublic}
                aria-describedby={publicHintId}
                disabled={isPending}
                onCheckedChange={(checked) => {
                  update((current) => ({ ...current, isPublic: checked }));
                }}
              />
              <div className="grid gap-1">
                <Label htmlFor={publicId}>Publicly readable</Label>
                <p id={publicHintId} className="text-xs text-muted-foreground">
                  Anyone, signed in or not, can view this workspace.
                </p>
              </div>
            </div>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Info aria-hidden className="mt-px size-3.5 shrink-0" />
              Sharing a workspace does not share your private genomes.
            </p>
          </>
        )}
        {saveError !== null && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden />
            <AlertTitle>Sharing was not saved</AlertTitle>
            <AlertDescription>
              {workspaceErrorMessage(
                saveError,
                "The Workspace did not change the sharing.",
              )}
            </AlertDescription>
          </Alert>
        )}
        <p role="status" className="sr-only">
          {announcement}
        </p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button
          onClick={handleSave}
          disabled={!canSave}
          aria-busy={isPending || undefined}
        >
          {isPending ? (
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

export function ShareDialog({
  open,
  onOpenChange,
  item,
  finalFocus,
}: ShareDialogProps) {
  const { save, isPending } = useShareWorkspace(item.path);
  const searchRef = useRef<HTMLInputElement>(null);
  if (shareBlockedReason([item]) !== null) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A save in flight cannot be called back, so the dialog stays until it answers.
        if (next || !isPending) onOpenChange(next);
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-lg"
        finalFocus={finalFocus}
        // The search box exists only once sharing has loaded; until then the default first control.
        initialFocus={() => searchRef.current ?? true}
      >
        <ShareForm
          item={item}
          searchRef={searchRef}
          save={save}
          isPending={isPending}
          onClose={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
