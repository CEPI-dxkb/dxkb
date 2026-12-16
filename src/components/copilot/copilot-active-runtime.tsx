"use client";

import { useEffect, useRef } from "react";
import { useStorageItem } from "@/hooks/use-storage-item";
import { useCopilotChat } from "@/hooks/copilot/use-copilot-chat";
import { useCopilotModels } from "@/hooks/copilot/use-copilot-queries";
import { writeStorageItem } from "@/lib/browser-storage";
import { resolveCopilotModel } from "@/lib/copilot/models";
import { sessionStorageKey } from "@/lib/copilot/paths";
import { isCopilotTurnActive } from "@/lib/copilot/turn";
import type { CopilotModel } from "@/lib/copilot/types";
import type { CopilotRuntimeState } from "./copilot-provider";

const modelStorageKey = "dxkb-copilot-model";
const emptyModels: CopilotModel[] = [];

interface ActiveCopilotRuntimeProps {
  username: string;
  active: boolean;
  onRuntimeChange: (state: CopilotRuntimeState) => void;
}

/**
 * Heavy Copilot runtime (chat SSE streaming, models query, session persistence).
 * Loaded lazily via `next/dynamic` on the first use (a surface opens or the
 * `/copilot` page shows) and then kept mounted, so the chat/SSE/turn bundle is
 * not fetched on document loads where Copilot stays closed.
 */
export function ActiveCopilotRuntime({
  username,
  active,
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

  const actionsRef = useRef({ chat });
  useEffect(() => {
    actionsRef.current = { chat };
  });

  useEffect(() => {
    if (active && sessionId === null) {
      writeStorageItem(storageKey, crypto.randomUUID());
    }
  }, [active, storageKey, sessionId]);

  const {
    active: chatActive,
    error: chatError,
    stopping: chatStopping,
    pausedPlans,
  } = chat;

  useEffect(() => {
    onRuntimeChange({
      sessionId,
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
