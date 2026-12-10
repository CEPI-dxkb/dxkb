"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useState,
  type PropsWithChildren,
} from "react";
import type { CopilotChat } from "@/hooks/copilot/use-copilot-chat";
import { useAuth } from "@/lib/auth/provider";
import { copilotPagePath } from "@/lib/copilot/paths";
import type { CopilotModel } from "@/lib/copilot/types";
import type { CopilotSurface } from "@/lib/ui-preferences/definitions";
import { useUiPreference } from "@/lib/ui-preferences/provider";
import { noop } from "@/lib/utils";

export interface CopilotRuntimeState {
  sessionId: string | null;
  selectSession: (sessionId: string) => void;
  newChat: () => void;
  models: CopilotModel[];
  modelsError: Error | null;
  modelsLoading: boolean;
  model: string | null;
  setModel: (model: string) => void;
  chat: CopilotChat;
  turnActive: boolean;
}

const emptyPausedPlans: ReadonlySet<string> = new Set();
const emptyModels: CopilotModel[] = [];

const idleCopilotChat: CopilotChat = {
  active: null,
  error: null,
  stopping: false,
  dismissError: noop,
  send: () => Promise.resolve({ status: "busy" }),
  stop: () => Promise.resolve(),
  reload: () => Promise.resolve(),
  pausedPlans: emptyPausedPlans,
  pausePlan: noop,
  resumePlan: noop,
  isPlanPaused: () => false,
};

const idleRuntimeState: CopilotRuntimeState = {
  sessionId: null,
  selectSession: noop,
  newChat: noop,
  models: emptyModels,
  modelsError: null,
  modelsLoading: false,
  model: null,
  setModel: noop,
  chat: idleCopilotChat,
  turnActive: false,
};

// Loaded only when signed in (`available === true`), keeping SSE/chat/turn/models JS
// out of every route's initial bundle for signed-out visitors.
const ActiveCopilotRuntime = dynamic(
  () =>
    import("./copilot-active-runtime").then(
      (module) => module.ActiveCopilotRuntime,
    ),
  { ssr: false },
);

interface CopilotContextValue {
  available: boolean;
  username: string | null;
  onCopilotPage: boolean;
  openSurface: CopilotSurface | null;
  preferredSurface: CopilotSurface;
  open: (surface?: CopilotSurface) => void;
  close: () => void;
  /** The open surface is folded into the edge tab: still mounted (chat, scroll and draft kept) but hidden and inert. */
  minimized: boolean;
  /** A turn ran while minimized; cleared on restore. */
  unread: boolean;
  minimize: () => void;
  restore: () => void;
  sessionId: string | null;
  selectSession: (sessionId: string) => void;
  newChat: () => void;
  models: CopilotModel[];
  modelsError: Error | null;
  modelsLoading: boolean;
  model: string | null;
  setModel: (model: string) => void;
  chat: CopilotChat;
}

const CopilotContext = createContext<CopilotContextValue | null>(null);

/** Mounted once in the root layout; fetches nothing until a surface opens. */
export function CopilotProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const pathname = usePathname();
  const onCopilotPage = pathname === copilotPagePath;
  const [preferredSurface, setPreferredSurface] = useUiPreference("copilotSurface");
  const [openSurface, setOpenSurface] = useState<CopilotSurface | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [unread, setUnread] = useState(false);
  const [runtimeState, setRuntimeState] =
    useState<CopilotRuntimeState>(idleRuntimeState);

  // Every way of closing, or of opening a surface, starts the next one open rather than minimized.
  const unminimize = () => {
    setMinimized(false);
    setUnread(false);
  };

  // The full page replaces the panel or window; leaving it does not reopen them.
  const [wasOnCopilotPage, setWasOnCopilotPage] = useState(onCopilotPage);
  if (onCopilotPage !== wasOnCopilotPage) {
    setWasOnCopilotPage(onCopilotPage);
    if (onCopilotPage) {
      setOpenSurface(null);
      unminimize();
    }
  }

  const available = user !== null;
  const [wasAvailable, setWasAvailable] = useState(available);
  if (available !== wasAvailable) {
    setWasAvailable(available);
    if (!available) {
      setRuntimeState(idleRuntimeState);
      setOpenSurface(null);
      unminimize();
    }
  }

  const active = available && (openSurface !== null || onCopilotPage);
  const runtime = available ? runtimeState : idleRuntimeState;

  const visibleSurface = onCopilotPage || !available ? null : openSurface;
  const isMinimized = visibleSurface !== null && minimized;
  if (isMinimized && !unread && runtime.turnActive) {
    setUnread(true);
  }

  const value: CopilotContextValue = {
    available,
    username: user?.username ?? null,
    onCopilotPage,
    openSurface: visibleSurface,
    preferredSurface,
    open: (surface = preferredSurface) => {
      if (surface !== preferredSurface) setPreferredSurface(surface);
      setOpenSurface(surface);
      unminimize();
    },
    close: () => {
      setOpenSurface(null);
      unminimize();
    },
    minimized: isMinimized,
    unread: isMinimized && unread,
    minimize: () => {
      if (visibleSurface !== null) setMinimized(true);
    },
    restore: unminimize,
    sessionId: runtime.sessionId,
    selectSession: runtime.selectSession,
    newChat: runtime.newChat,
    models: runtime.models,
    modelsError: runtime.modelsError,
    modelsLoading: runtime.modelsLoading,
    model: runtime.model,
    setModel: runtime.setModel,
    chat: runtime.chat,
  };

  return (
    <CopilotContext.Provider value={value}>
      {user !== null && (
        <ActiveCopilotRuntime
          username={user.username}
          active={active}
          onRuntimeChange={setRuntimeState}
        />
      )}
      {children}
    </CopilotContext.Provider>
  );
}

export function useOptionalCopilot(): CopilotContextValue | null {
  return useContext(CopilotContext);
}

export function useCopilot(): CopilotContextValue {
  const context = useContext(CopilotContext);
  if (!context) {
    throw new Error("useCopilot must be used within <CopilotProvider>");
  }
  return context;
}
