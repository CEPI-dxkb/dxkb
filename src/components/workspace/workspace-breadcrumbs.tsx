import {
  PageHeaderCrumbs,
  type PageHeaderCrumb,
} from "@/components/headers/page-header";
import {
  buildWorkspaceBreadcrumbs,
  publicWorkspacesLabel,
  type WorkspaceBreadcrumbViewMode,
} from "@/lib/services/workspace/path-utils";

interface WorkspaceHeaderInput {
  /** "root" is the shared workspace list at `/workspace/<user>`. */
  mode: WorkspaceBreadcrumbViewMode;
  /** Relative to the mode's root, as the browser takes it (home folder children, `user/folder` when shared or public). */
  path: string;
  username: string;
  currentUsername?: string;
  workspaceRootUsername?: string;
}

/** The place has no parent worth a link: the title already names it. */
function isTitleOnlyRoot({ mode, path }: WorkspaceHeaderInput): boolean {
  return mode === "root" || (mode !== "public" && path === "");
}

/**
 * The header's ancestor trail: every linked step above the current folder, which is the title
 * (`workspaceTitle`). Empty at a root.
 */
export function workspaceCrumbs(input: WorkspaceHeaderInput): PageHeaderCrumb[] {
  if (isTitleOnlyRoot(input)) return [];
  return buildWorkspaceBreadcrumbs(input).flatMap(({ label, href }) =>
    href === undefined ? [] : [{ label, href }],
  );
}

/**
 * The header's trail (`workspaceCrumbs`). Its links do not prefetch: each is a
 * folder's live listing, and a deep path would prefetch every ancestor on view.
 */
export function WorkspaceCrumbs(input: WorkspaceHeaderInput) {
  return <PageHeaderCrumbs items={workspaceCrumbs(input)} prefetch={false} />;
}

/** The page's h1: the current folder's name, or the place's own name at a root. */
export function workspaceTitle(input: WorkspaceHeaderInput): string {
  if (input.mode === "root") return "Shared with me";
  if (input.mode === "public" && input.path === "") return publicWorkspacesLabel;
  const steps = buildWorkspaceBreadcrumbs(input);
  // At a home root the user's name is the first step, with "home" (the current folder) after it.
  return input.path === ""
    ? (steps.at(0)?.label ?? "")
    : (steps.at(-1)?.label ?? "");
}
