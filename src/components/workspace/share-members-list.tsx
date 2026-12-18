"use client";

import { useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatOwner } from "@/lib/services/workspace/helpers";
import type { ShareMember } from "@/lib/services/workspace/share-rules";

export type AssignablePermission = "r" | "w";

const permissionOptions: { value: AssignablePermission; label: string }[] = [
  { value: "r", label: "Can view" },
  { value: "w", label: "Can edit" },
];

function isAssignable(value: unknown): value is AssignablePermission {
  return value === "r" || value === "w";
}

interface ShareMembersListProps {
  ownerId: string;
  members: readonly ShareMember[];
  onPermissionChange: (user: string, permission: AssignablePermission) => void;
  onRemove: (user: string) => void;
  disabled: boolean;
  /** Takes focus when the last member's row is removed. */
  emptyFocus: RefObject<HTMLElement | null>;
}

export function ShareMembersList({
  ownerId,
  members,
  onPermissionChange,
  onRemove,
  disabled,
  emptyFocus,
}: ShareMembersListProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const owner = formatOwner(ownerId);

  // The pressed button leaves with its row, so focus moves to the row that takes its place.
  const remove = (user: string, index: number) => {
    flushSync(() => {
      onRemove(user);
    });
    const buttons = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-remove-member]") ??
        [],
    );
    (buttons.at(Math.min(index, buttons.length - 1)) ?? emptyFocus.current)?.focus();
  };

  return (
    <div className="grid gap-1.5">
      <ul
        ref={listRef}
        aria-label="People with access"
        className="grid divide-y rounded-lg border"
      >
        <li
          aria-label={owner}
          className="flex min-h-11 items-center gap-2 px-3 py-1.5 text-sm"
        >
          <span className="min-w-0 flex-1 truncate" title={ownerId}>
            {owner}
          </span>
          <span className="text-xs text-muted-foreground">Owner</span>
        </li>
        {members.map((member, index) => {
          const name = formatOwner(member.user);
          return (
            <li
              key={member.user}
              aria-label={name}
              className="flex min-h-11 items-center gap-2 px-3 py-1.5 text-sm"
            >
              <span className="min-w-0 flex-1 truncate" title={member.user}>
                {name}
              </span>
              {member.permission === "a" ? (
                <span className="text-xs text-muted-foreground">
                  Administrator
                </span>
              ) : (
                <Select
                  items={permissionOptions}
                  value={member.permission}
                  onValueChange={(value) => {
                    if (isAssignable(value)) {
                      onPermissionChange(member.user, value);
                    }
                  }}
                  disabled={disabled}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={`Permission for ${name}`}
                    className="w-28 shrink-0"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {permissionOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-remove-member=""
                aria-label={`Remove ${name}`}
                title={`Remove ${name}`}
                disabled={disabled}
                onClick={() => {
                  remove(member.user, index);
                }}
              >
                <X aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      {members.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Not shared with anyone yet.
        </p>
      )}
    </div>
  );
}
