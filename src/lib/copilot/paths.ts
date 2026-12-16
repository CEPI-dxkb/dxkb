/** A plain module (no `"use client"`), so server code reads the value itself. */
export const copilotPagePath = "/copilot";

/** The localStorage key of the user's open chat; the provider writes it on a pick or a new chat, the runtime reads it. */
export function sessionStorageKey(username: string): string {
  return `dxkb-copilot-session:${username}`;
}
