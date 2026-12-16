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
 * history entry. Returns the notice to show (the state is too large for an
 * address, or the browser refused the write; `null` when it was written) and
 * whether the browser `refused` it, which leaves the address as it was, so the
 * state is not in step with it and a later save must try again.
 * The default state removes the param. Browser only.
 */
function writeFluHash(state: FluSearchState): { notice: string | null; refused: boolean } {
  const { hash, tooLarge } = serializeFluHash(state, window.location.hash);
  if (hash !== window.location.hash) {
    const { pathname, search } = window.location;
    try {
      window.history.replaceState(null, "", `${pathname}${search}${hash}`);
    } catch (error) {
      const reason = formatUserFacingErrorMessage(error, unknownWriteFailure);
      return {
        notice: `Unable to save these selections in browser history (${reason}). Back and bookmarks may not restore this search.`,
        refused: true,
      };
    }
  }
  return { notice: tooLarge ? fluHashTooLargeNotice : null, refused: false };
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
 * - While the form stays mounted it follows the address the same way when the
 *   document's fragment changes under it (`hashchange`, `popstate`: another
 *   bookmark pasted into the address bar, Back or Forward between hash
 *   entries). `replaceState` fires neither, so every event is external. The
 *   write pending then was made against another entry and is dropped; the
 *   restore goes through the same normalizer and writes nothing back. An
 *   address with no valid `fluSearch` (an unrelated anchor, or a bookmark that
 *   does not parse) leaves the form as it is and writes nothing by itself, but
 *   the address no longer holds the form's state: the next `saveNow` writes it
 *   (Search, so Back returns to the form), whatever it was last in step with.
 * - Every later change of `state` is written after `fluHashDebounceMs` of calm.
 *   The restore itself writes nothing, and a form never edited leaves the
 *   address as it found it. Each write calls `onNotice` with its outcome: the
 *   state does not fit an address, the browser refused, or `null`, which also
 *   drops the restore's note.
 * - The returned `saveNow(state)` writes at once (before Search navigates away,
 *   so Back returns to the filled form). A write the browser refuses leaves the
 *   state out of step with the address, so the next `saveNow` tries it again.
 *   A write left pending when the form unmounts is dropped, never flushed: by
 *   then the address may already be another page's.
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
  // `null` once the address holds no search of the form's (it moved to an unrelated
  // anchor or a bookmark that does not parse): no state is then in step with it, so
  // Search writes the form's again, and nothing is written until then or an edit.
  const syncedRef = useRef<FluSearchState | null>(state);

  // The address is an external system the server never sees, so reading it is an
  // effect's job (after mount, and again on `hashchange` and `popstate`, below);
  // the form's own setters take what it holds.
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

  // The debounced write waiting, so an address change can cancel it.
  const pendingWriteRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const followAddress = useEffectEvent(() => {
    // A write pending was made against the entry the address just left.
    if (pendingWriteRef.current !== null) clearTimeout(pendingWriteRef.current);
    pendingWriteRef.current = null;
    const restored = readFluHash();
    if (restored === null) {
      // The form stays as it is, but the address no longer holds it.
      syncedRef.current = null;
      return;
    }
    syncedRef.current = restored.state;
    applyRestored(restored);
  });
  useEffect(() => {
    const follow = () => {
      followAddress();
    };
    window.addEventListener("hashchange", follow);
    window.addEventListener("popstate", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
      window.removeEventListener("popstate", follow);
    };
  }, []);

  const saveNow = useCallback(
    (next: FluSearchState) => {
      if (next === syncedRef.current) return;
      const { notice, refused } = writeFluHash(next);
      // A refused write left the old address: the state stays unsynced, so Search writes it again.
      if (!refused) syncedRef.current = next;
      onNotice(notice);
    },
    [onNotice],
  );

  useEffect(() => {
    if (state === syncedRef.current) return;
    const timeout = setTimeout(() => {
      pendingWriteRef.current = null;
      saveNow(state);
    }, fluHashDebounceMs);
    pendingWriteRef.current = timeout;
    return () => {
      clearTimeout(timeout);
      if (pendingWriteRef.current === timeout) pendingWriteRef.current = null;
    };
  }, [state, saveNow]);

  return saveNow;
}
