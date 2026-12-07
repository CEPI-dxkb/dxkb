"use client";

import { useQuery } from "@tanstack/react-query";
import { DataRepository } from "@/lib/data-api/client";
import {
  fastaEmptyMessage,
  type FastaResource,
  type FastaSequenceType,
} from "@/lib/data-api/fasta";
import { cleanFastaText, type FastaText } from "@/lib/fasta-text";

const repository = new DataRepository();

export interface FastaTextRequest {
  resource: FastaResource;
  type: FastaSequenceType;
  ids: readonly string[];
}

async function fetchFastaText(
  { resource, type, ids }: FastaTextRequest,
  signal: AbortSignal,
): Promise<FastaText> {
  const blob = await repository.fasta(resource, { type, ids: [...ids] }, signal);
  const cleaned = cleanFastaText(await blob.text());
  if (cleaned.recordCount === 0) throw new Error(fastaEmptyMessage(type));
  return cleaned;
}

/**
 * The FASTA text for a dialog. TanStack Query cancels a request still in
 * flight when its last observer unmounts, which the dialog's body does when
 * the dialog closes.
 */
export function useFastaText(request: FastaTextRequest) {
  return useQuery({
    queryKey: ["fasta-text", request.resource, request.type, request.ids],
    queryFn: ({ signal }) => fetchFastaText(request, signal),
    // The app client retries once by default; a retry would cost a second FASTA request.
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
  });
}
