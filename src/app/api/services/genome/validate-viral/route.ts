import { NextRequest, NextResponse } from "next/server";
import { dataApiRowsResponse } from "@/lib/api/data-api-rows";
import { withAuth } from "@/lib/auth/server/route";
import { getRequiredEnv } from "@/lib/env";
import { buildGenomeInClause } from "../utils";

interface ValidateViralBody {
  genome_ids?: unknown;
}

export const POST = withAuth(async (request: NextRequest, { token }) => {
  const body = (await request.json()) as ValidateViralBody;
  const genomeIds: string[] = Array.isArray(body.genome_ids)
    ? (body.genome_ids as string[])
    : [];

  if (genomeIds.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const inClause = buildGenomeInClause(genomeIds);

  if (!inClause) {
    return NextResponse.json({ results: [] });
  }

  const queryString = `?in(genome_id,(${inClause}))&select(genome_id,superkingdom,genome_length,contigs)&limit(${String(Math.min(genomeIds.length, 5000))})`;
  const url = `${getRequiredEnv("NEXT_PUBLIC_DATA_API")}/genome/${queryString}`;

  return dataApiRowsResponse(url, token, "genome validation");
});
