"use client";

import { useCallback, useEffect, useEffectEvent, useRef } from "react";

import { applyFluChange } from "@/lib/influenza-search/normalize";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";
import { fluHashTooLargeNotice, parseFluHash, serializeFluHash } from "@/lib/influenza-search/url-state";
import { formatUserFacingErrorMessage } from "@/lib/utils";

/** The legacy page waited this long after the last edit before it wrote the address. */
export const fluHashDebounceMs = 200;

/** What the browser's own refusal reads as, when it gives none. */
const unknownWriteFailure = "the browser gave no reason";

/** A hash the form can restore: its state, and a notice when part of the bookmark could not be restored. */
function readFluHash(): { state: FluSearchState; notice: string | null } | null {
  const parsed = parseFluHash(window.location.hash);
  if (parsed === null) return null;
  // The same path an edit takes, from the blank form: what the bookmark holds replaces it whole.
  return { state: applyFluChange(defaultFluSearchState, parsed.state), notice: parsed.notice ?? null };
}

/**
 * Writes `state` as the `fluSearch` param of the address (keeping the path, the
 * query and the other hash params) with `replaceState`, so typing adds no
 * history entry. Returns the notice to show: the state is too large for an
 * address, or the browser refused the write; `null` when it was written.
 * The default state removes the param. Browser only.
 */
function writeFluHash(state: FluSearchState): string | null {
  const { hash, tooLarge } = serializeFluHash(state, window.location.hash);
  if (hash !== window.location.hash) {
    const { pathname, search } = window.location;
    try {
      window.history.replaceState(null, "", `${pathname}${search}${hash}`);
    } catch (error) {
      const reason = formatUserFacingErrorMessage(error, unknownWriteFailure);
      return `Unable to save these selections in browser history (${reason}). Back and bookmarks may not restore this search.`;
    }
  }
  return tooLarge ? fluHashTooLargeNotice : null;
}

/**
 * Keeps the Influenza Search form and the `#fluSearch=` bookmark of the address
 * in step (the legacy page's `fluSearch` v1 hash, restored from a bookmark, the
 * ticket's URL or the old page's address):
 *
 * - Once after mount, the address is read and `onRestore` receives its state
 *   (and `onNotice` the note for a bookmark that could not be restored in
 *   full). It is never read while rendering (the server has no address, so the
 *   first render is always the default form), and what it holds is kept even
 *   when an option list lacks it.
 * - Every later change of `state` is written after `fluHashDebounceMs` of calm.
 *   The restore itself writes nothing, and a form never edited leaves the
 *   address as it found it. Each write calls `onNotice` with its outcome: the
 *   state does not fit an address, the browser refused, or `null`, which also
 *   drops the restore's note.
 * - The returned `saveNow(state)` writes at once (before Search navigates away,
 *   so Back returns to the filled form). A write left pending when the form
 *   unmounts is dropped, never flushed: by then the address may already be
 *   another page's.
 *
 * The form owns the notice and the state, so both callbacks are the form's:
 * `onNotice` must be stable (a state setter), as the write depends on it.
 */
export function useInfluenzaHash(
  state: FluSearchState,
  {
    onRestore,
    onNotice,
  }: {
    onRestore: (state: FluSearchState) => void;
    onNotice: (notice: string | null) => void;
  },
): (state: FluSearchState) => void {
  // The state the address holds, or was just given: a render with it writes nothing.
  const syncedRef = useRef(state);

  // The address is an external system the server never sees, so reading it is an
  // effect's job (once, after mount); the form's own setters take what it holds.
  const applyRestored = useEffectEvent((restored: { state: FluSearchState; notice: string | null }) => {
    onNotice(restored.notice);
    onRestore(restored.state);
  });
  useEffect(() => {
    const restored = readFluHash();
    if (restored === null) return;
    syncedRef.current = restored.state;
    applyRestored(restored);
  }, []);

  const saveNow = useCallback(
    (next: FluSearchState) => {
      if (next === syncedRef.current) return;
      syncedRef.current = next;
      onNotice(writeFluHash(next));
    },
    [onNotice],
  );

  useEffect(() => {
    if (state === syncedRef.current) return;
    const timeout = setTimeout(() => {
      saveNow(state);
    }, fluHashDebounceMs);
    return () => {
      clearTimeout(timeout);
    };
  }, [state, saveNow]);

  return saveNow;
}
