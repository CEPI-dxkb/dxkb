import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/server/route";
import { dataApiRowsResponse } from "@/lib/api/data-api-rows";
import { getRequiredEnv } from "@/lib/env";
import { buildGenomeInClause } from "../utils";

interface GenomeByIdsBody {
  genome_ids?: unknown;
  fields?: unknown;
}

const defaultFields = [
  "genome_id",
  "genome_name",
  "public",
  "owner",
  "reference_genome",
  "strain",
  "superkingdom",
];

/** Default fields plus caller extras; only plain identifiers pass, so a name cannot close `select(` and append its own RQL. */
function selectFields(extra: unknown): string[] {
  const requested = Array.isArray(extra)
    ? extra.filter(
        (field): field is string =>
          typeof field === "string" && /^[a-z0-9_]+$/.test(field),
      )
    : [];
  return [...new Set([...defaultFields, ...requested])];
}

export const POST = withAuth(async (request: NextRequest, { token }) => {
  const body = (await request.json()) as GenomeByIdsBody;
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

  const queryString = `?in(genome_id,(${inClause}))&select(${selectFields(body.fields).join(",")})&limit(${String(Math.min(genomeIds.length, 100))})`;
  const url = `${getRequiredEnv("NEXT_PUBLIC_DATA_API")}/genome/${queryString}`;

  return dataApiRowsResponse(url, token, "genome lookup");
});
