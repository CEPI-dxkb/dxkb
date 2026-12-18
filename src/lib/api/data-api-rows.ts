import "server-only";

import { NextResponse } from "next/server";

import {
  fetchUpstream,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";

export async function dataApiRowsResponse(
  url: string,
  token: string,
  label: string,
): Promise<NextResponse> {
  const response = await fetchUpstream(
    url,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: token,
      },
    },
    { service: upstreamServices.dataApi, timeoutMs: upstreamTimeoutMs.dataApi },
  );

  if (!response.ok) {
    // An outage keeps its 502/503/504 wording; a 4xx keeps the "BV-BRC <label> failed" message.
    if (response.status >= 500) {
      throw await upstreamResponseError(response, upstreamServices.dataApi);
    }
    // A stalled error body is still under the budget: keep the 4xx answer.
    const errorText = await response.text().catch(() => "");
    console.error(`BV-BRC ${label} error:`, response.status, errorText);
    return NextResponse.json(
      {
        error: `BV-BRC ${label} failed: ${String(response.status)} ${response.statusText}`,
      },
      { status: response.status },
    );
  }

  // The budget also covers the body, so a stall surfaces here, not in fetchUpstream.
  let data: unknown[] | { items?: unknown[] };
  try {
    data = (await response.json()) as unknown[] | { items?: unknown[] };
  } catch (error) {
    return upstreamFailureResponse(error, upstreamServices.dataApi);
  }
  const results = Array.isArray(data) ? data : data.items ?? [];

  return NextResponse.json({ results });
}
