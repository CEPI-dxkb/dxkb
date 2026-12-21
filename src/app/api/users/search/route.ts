import { NextResponse } from "next/server";
import { statusToErrorCode } from "@/lib/api/types";
import {
  describeUpstreamFailure,
  fetchUpstream,
  upstreamResponseError,
  upstreamServices,
  upstreamTimeoutMs,
} from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { withAuth } from "@/lib/auth/server/route";
import { getRequiredEnv } from "@/lib/env";
import { capitalize, errorMessageOf } from "@/lib/utils";
import {
  buildUserSearchQuery,
  parseUserSearchRows,
  userSearchMaxLength,
  userSearchMinLength,
  type UserSearchResponse,
} from "@/lib/users/user-search";

function invalidResponse(): NextResponse {
  return NextResponse.json(
    {
      error: `${capitalize(upstreamServices.userService)} returned an invalid response.`,
      code: statusToErrorCode(502),
    },
    { status: 502 },
  );
}

function validationResponse(error: string): NextResponse {
  return NextResponse.json(
    { error, code: statusToErrorCode(400) },
    { status: 400 },
  );
}

export const GET = withAuth(async (request, { token }) => {
  const text = new URL(request.url).searchParams.get("q") ?? "";
  if (text.trim().length > userSearchMaxLength) {
    return validationResponse(
      `Enter at most ${String(userSearchMaxLength)} characters to search for a user.`,
    );
  }
  const query = buildUserSearchQuery(text);
  if (!query) {
    return validationResponse(
      `Enter at least ${String(userSearchMinLength)} characters to search for a user.`,
    );
  }

  try {
    const base = getRequiredEnv("USER_URL").replace(/\/+$/, "");
    const response = await fetchUpstream(
      `${base}/?${query}`,
      { method: "GET", headers: { Accept: "application/json", Authorization: token } },
      {
        service: upstreamServices.userService,
        timeoutMs: upstreamTimeoutMs.userSearch,
      },
    );
    if (!response.ok) {
      throw await upstreamResponseError(response, upstreamServices.userService);
    }

    // The budget also bounds the body, so a stall rejects here with a raw TimeoutError that must stay a 504, not a bad body.
    const rows: unknown = await response.json().catch((error: unknown) => {
      if (describeUpstreamFailure(error, upstreamServices.userService)) {
        throw error;
      }
      return null;
    });
    const users = parseUserSearchRows(rows);
    if (!users) {
      console.error(
        "User search failed:",
        "the response was not a list of rows that each carry an id and a realm",
      );
      return invalidResponse();
    }
    return NextResponse.json<UserSearchResponse>({ users });
  } catch (error) {
    console.error("User search failed:", errorMessageOf(error));
    return upstreamFailureResponse(error, upstreamServices.userService);
  }
});
