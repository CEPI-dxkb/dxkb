"use client";

import { useEffect, useRef } from "react";
import { useStorageItem } from "@/hooks/use-storage-item";
import { useCopilotChat } from "@/hooks/copilot/use-copilot-chat";
import { useCopilotModels } from "@/hooks/copilot/use-copilot-queries";
import { writeStorageItem } from "@/lib/browser-storage";
import { resolveCopilotModel } from "@/lib/copilot/models";
import { isCopilotTurnActive } from "@/lib/copilot/turn";
import type { CopilotModel } from "@/lib/copilot/types";
import type {
  CopilotRuntimeState,
  PendingSessionAction,
} from "./copilot-provider";

const modelStorageKey = "dxkb-copilot-model";
const emptyModels: CopilotModel[] = [];

function sessionStorageKey(username: string): string {
  return `dxkb-copilot-session:${username}`;
}

interface ActiveCopilotRuntimeProps {
  username: string;
  active: boolean;
  pendingSessionAction: PendingSessionAction | null;
  onConsumePendingSessionAction: (action: PendingSessionAction) => void;
  onRuntimeChange: (state: CopilotRuntimeState) => void;
}

/**
 * Heavy Copilot runtime (chat SSE streaming, models query, session persistence).
 * Loaded lazily via `next/dynamic` only when a user is signed in (`available`),
 * keeping the chat/SSE/turn bundle out of signed-out visits on every route.
 */
export function ActiveCopilotRuntime({
  username,
  active,
  pendingSessionAction,
  onConsumePendingSessionAction,
  onRuntimeChange,
}: ActiveCopilotRuntimeProps) {
  const storageKey = sessionStorageKey(username);
  const sessionId = useStorageItem(storageKey);

  const modelsQuery = useCopilotModels(active);
  const models = modelsQuery.data ?? emptyModels;
  const modelsError = modelsQuery.error;
  const modelsLoading = modelsQuery.isPending && active;
  const storedModel = useStorageItem(modelStorageKey);
  const model = resolveCopilotModel(models, storedModel);

  const chat = useCopilotChat(username);
  const turnActive = isCopilotTurnActive(chat.active?.turn ?? null);

  const actionsRef = useRef({ storageKey, chat });
  useEffect(() => {
    actionsRef.current = { storageKey, chat };
  });

  useEffect(() => {
    if (pendingSessionAction !== null) {
      if (pendingSessionAction.type === "select") {
        writeStorageItem(storageKey, pendingSessionAction.sessionId);
      } else {
        writeStorageItem(storageKey, crypto.randomUUID());
        actionsRef.current.chat.dismissError();
      }
      onConsumePendingSessionAction(pendingSessionAction);
      return;
    }
    if (active && sessionId === null) {
      writeStorageItem(storageKey, crypto.randomUUID());
    }
  }, [
    active,
    storageKey,
    sessionId,
    pendingSessionAction,
    onConsumePendingSessionAction,
  ]);

  const {
    active: chatActive,
    error: chatError,
    stopping: chatStopping,
    pausedPlans,
  } = chat;

  useEffect(() => {
    if (pendingSessionAction !== null) return;
    onRuntimeChange({
      sessionId,
      selectSession: (next) => {
        writeStorageItem(actionsRef.current.storageKey, next);
      },
      newChat: () => {
        writeStorageItem(actionsRef.current.storageKey, crypto.randomUUID());
        actionsRef.current.chat.dismissError();
      },
      models,
      modelsError,
      modelsLoading,
      model,
      setModel: (next) => {
        writeStorageItem(modelStorageKey, next);
      },
      chat: {
        active: chatActive,
        error: chatError,
        stopping: chatStopping,
        pausedPlans,
        dismissError: () => {
          actionsRef.current.chat.dismissError();
        },
        send: (options) => actionsRef.current.chat.send(options),
        stop: () => actionsRef.current.chat.stop(),
        reload: (id) => actionsRef.current.chat.reload(id),
        pausePlan: (planId) => {
          actionsRef.current.chat.pausePlan(planId);
        },
        resumePlan: (planId) => {
          actionsRef.current.chat.resumePlan(planId);
        },
        isPlanPaused: (planId) => actionsRef.current.chat.isPlanPaused(planId),
      },
      turnActive,
    });
  }, [
    pendingSessionAction,
    onRuntimeChange,
    sessionId,
    models,
    modelsError,
    modelsLoading,
    model,
    chatActive,
    chatError,
    chatStopping,
    pausedPlans,
    turnActive,
  ]);

  return null;
}
