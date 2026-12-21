import { NextRequest, NextResponse } from "next/server";
import { buildLoopbackRpcSuccess } from "@/lib/e2e-fixtures/envelopes";

const e2eAdminProfile = {
  id: "e2e-test-user@patricbrc.org",
  email: "e2e@example.com",
  email_verified: true,
  first_name: "E2E",
  middle_name: "",
  last_name: "User",
  creation_date: "2026-01-01T00:00:00Z",
  l_id: "e2e-test-user",
  last_login: "2026-01-01T00:00:00Z",
  organisms: "",
  reverification: false,
  source: "bvbrc",
  roles: ["admin"],
};

const e2eTargetProfile = {
  id: "e2e-target-user@patricbrc.org",
  email: "target@example.com",
  email_verified: true,
  first_name: "Target",
  middle_name: "",
  last_name: "User",
  creation_date: "2026-01-02T00:00:00Z",
  l_id: "e2e-target-user",
  last_login: "2026-01-02T00:00:00Z",
  organisms: "",
  reverification: false,
  source: "bvbrc",
  roles: [],
};

const e2eAdminToken = "un=e2e-test-user@patricbrc.org|e2e-admin-token";
const e2eTargetToken = "un=e2e-target-user@patricbrc.org|e2e-target-token";

function tokenResponse(token: string): NextResponse {
  return new NextResponse(token, {
    status: 200,
    headers: { Authorization: token, "Content-Type": "text/plain" },
  });
}

function requestedUserId(path: string): string | null {
  const encodedUserId = path.slice("user/".length);
  if (!encodedUserId) return null;
  try {
    return decodeURIComponent(encodedUserId);
  } catch {
    return null;
  }
}

const e2eSearchUsers = [
  { id: "e2e-test-user", first_name: "E2E", last_name: "User", realm: "patricbrc.org" },
  { id: "e2e-target-user", first_name: "Target", last_name: "User", realm: "patricbrc.org" },
  { id: "dovie", first_name: "Dovie", last_name: "Tester", realm: "bvbrc" },
  { id: "alice", first_name: "Alice", last_name: "Anders", realm: "bvbrc" },
  { id: "jimdavis", first_name: "Jim", last_name: "Davis", realm: "patricbrc.org" },
];

const userSearchTerm =
  /^or\(eq\(id,re:(.*)\),eq\(first_name,re:\1\),eq\(last_name,re:\1\)\)$/;
const userSearchSelect = "select(id,first_name,last_name,source)";
const userSearchLimit = /^limit\(\d+\)$/;

/**
 * The literal text a user search's anchored, escaped regex stands for, or `null` for any other
 * query. Each RQL term is read as a decoded key, because Next's trailing-slash redirect (the route
 * asks `.../user/?...`) rewrites the query as `term=` pairs.
 */
function searchedText(url: URL): string | null {
  const keys = [...url.searchParams.keys()];
  if (keys.length !== 3) return null;
  const [term, select, limit] = keys as [string, string, string];
  if (select !== userSearchSelect || !userSearchLimit.test(limit)) return null;
  const pattern = userSearchTerm.exec(term)?.[1];
  if (!pattern?.startsWith("^")) return null;
  return pattern.slice(1).replace(/\\(.)/g, "$1");
}

function searchUsers(request: NextRequest): NextResponse | null {
  const text = searchedText(new URL(request.url));
  if (text === null) return null;
  if (!request.headers.get("Authorization")) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }
  const prefix = text.toLowerCase();
  return NextResponse.json(
    e2eSearchUsers
      .filter((user) =>
        [user.id, user.first_name, user.last_name].some((value) =>
          value.toLowerCase().startsWith(prefix),
        ),
      )
      .slice(0, 25),
  );
}

export function handleIdentityGet(
  path: string,
  request: NextRequest,
): NextResponse | null {
  if (path === "user") return searchUsers(request);
  if (!path.startsWith("user/")) return null;

  const userId = requestedUserId(path);
  if (userId === e2eAdminProfile.id || userId === e2eAdminProfile.l_id) {
    return NextResponse.json(e2eAdminProfile);
  }
  if (userId === e2eTargetProfile.id || userId === e2eTargetProfile.l_id) {
    return NextResponse.json(e2eTargetProfile);
  }
  return NextResponse.json({ error: "User not found" }, { status: 404 });
}

export async function handleIdentityPost(
  path: string,
  request: NextRequest,
  rpcMethod?: string,
): Promise<NextResponse | null> {
  if (path === "user-auth/sulogin") {
    const form = new URLSearchParams(await request.clone().text());
    if (
      form.get("username") !== e2eAdminProfile.id ||
      form.get("targetUser") !== e2eTargetProfile.l_id ||
      !form.get("password")
    ) {
      return new NextResponse("Invalid SU login", { status: 401 });
    }
    return tokenResponse(e2eTargetToken);
  }
  if (path === "user-auth") {
    const form = new URLSearchParams(await request.clone().text());
    if (
      form.get("username") !== e2eAdminProfile.l_id ||
      !form.get("password")
    ) {
      return new NextResponse("Invalid username or password", { status: 401 });
    }
    return tokenResponse(e2eAdminToken);
  }
  if (path === "user-register") return tokenResponse(e2eAdminToken);
  if (path === "user-password-reset" || path === "user-verification") {
    return NextResponse.json({ success: true });
  }
  if (path === "user" && rpcMethod === "setPassword") {
    return NextResponse.json(buildLoopbackRpcSuccess(true));
  }
  return null;
}
