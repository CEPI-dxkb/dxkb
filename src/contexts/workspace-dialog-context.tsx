"use client";

import {
  createContext,
  useContext,
  useReducer,
  type ReactNode,
  type Dispatch,
} from "react";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

export type ActiveDialog =
  | { type: "delete"; items: WorkspaceItem[] }
  | { type: "copy"; items: WorkspaceItem[]; mode: "copy" | "move" }
  | { type: "editType"; item: WorkspaceItem }
  | { type: "share"; item: WorkspaceItem }
  | { type: "createFolder" }
  | { type: "createWorkspace" }
  | { type: "upload"; files?: File[] }
  | { type: "downloadOptions"; paths: string[]; defaultName: string }
  | null;

type OpenDialog = NonNullable<ActiveDialog>;
type DialogOf<Type extends OpenDialog["type"]> = Extract<OpenDialog, { type: Type }>;

/** Each dialog that has opened, by type, with what it showed last. */
export type OpenedDialogs = {
  readonly [Type in OpenDialog["type"]]?: DialogOf<Type>;
};

export interface WorkspaceDialogState {
  activeDialog: ActiveDialog;
  /**
   * Every dialog opened so far, with what it last showed; CLOSE keeps it. A dialog mounts on its
   * first open (its code loads then) and keeps this content while it closes, so its text does not
   * change during the exit.
   */
  opened: OpenedDialogs;
}

export type WorkspaceDialogAction =
  | { type: "OPEN_DELETE"; items: WorkspaceItem[] }
  | { type: "OPEN_COPY"; items: WorkspaceItem[]; mode: "copy" | "move" }
  | { type: "OPEN_EDIT_TYPE"; item: WorkspaceItem }
  | { type: "OPEN_SHARE"; item: WorkspaceItem }
  | { type: "OPEN_CREATE_FOLDER" }
  | { type: "OPEN_CREATE_WORKSPACE" }
  | { type: "OPEN_UPLOAD"; files?: File[] }
  | { type: "OPEN_DOWNLOAD_OPTIONS"; paths: string[]; defaultName: string }
  | { type: "CLOSE"; only?: OpenDialog["type"] };

const initialState: WorkspaceDialogState = {
  activeDialog: null,
  opened: {},
};

/** The dialog an action leaves open, or `null`; the same object when the action changes nothing. */
function nextActiveDialog(
  activeDialog: ActiveDialog,
  action: WorkspaceDialogAction,
): ActiveDialog {
  switch (action.type) {
    case "OPEN_DELETE":
      return { type: "delete", items: action.items };
    case "OPEN_COPY":
      return { type: "copy", items: action.items, mode: action.mode };
    case "OPEN_EDIT_TYPE":
      return { type: "editType", item: action.item };
    case "OPEN_SHARE":
      return { type: "share", item: action.item };
    case "OPEN_CREATE_FOLDER":
      return { type: "createFolder" };
    case "OPEN_CREATE_WORKSPACE":
      return { type: "createWorkspace" };
    case "OPEN_UPLOAD":
      return { type: "upload", files: action.files };
    case "OPEN_DOWNLOAD_OPTIONS":
      return {
        type: "downloadOptions",
        paths: action.paths,
        defaultName: action.defaultName,
      };
    case "CLOSE":
      return action.only !== undefined && activeDialog?.type !== action.only
        ? activeDialog
        : null;
    default:
      return activeDialog;
  }
}

/**
 * Every open dialog is recorded in `opened` under its type here, once, so no `OPEN_*` case can
 * forget it (a dialog missing from `opened` never mounts).
 */
function dialogReducer(
  state: WorkspaceDialogState,
  action: WorkspaceDialogAction,
): WorkspaceDialogState {
  const activeDialog = nextActiveDialog(state.activeDialog, action);
  if (activeDialog === state.activeDialog) return state;
  return {
    activeDialog,
    opened: activeDialog
      ? { ...state.opened, [activeDialog.type]: activeDialog }
      : state.opened,
  };
}

interface WorkspaceDialogContextType {
  state: WorkspaceDialogState;
  dispatch: Dispatch<WorkspaceDialogAction>;
}

const WorkspaceDialogContext = createContext<
  WorkspaceDialogContextType | undefined
>(undefined);

export function WorkspaceDialogProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(dialogReducer, initialState);
  const value = { state, dispatch };
  return (
    <WorkspaceDialogContext.Provider value={value}>
      {children}
    </WorkspaceDialogContext.Provider>
  );
}

export function useWorkspaceDialog(): WorkspaceDialogContextType {
  const ctx = useContext(WorkspaceDialogContext);
  if (ctx === undefined) {
    throw new Error(
      "useWorkspaceDialog must be used within WorkspaceDialogProvider",
    );
  }
  return ctx;
}
