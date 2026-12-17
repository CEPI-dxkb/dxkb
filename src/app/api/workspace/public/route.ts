import { NextRequest, NextResponse } from "next/server";
import { readAuthSession } from "@/lib/auth/server/route";
import { upstreamServices } from "@/lib/api/upstream-failure";
import { upstreamFailureResponse } from "@/lib/api/upstream-route";
import { workspaceErrorReply } from "@/lib/api/workspace-proxy-error";
import { postWorkspaceRpc } from "@/lib/services/workspace/server-rpc";

const allowedMethods = new Set(["Workspace.ls", "Workspace.get"]);

/** Public proxy: no auth required (the token is forwarded if present) and only `Workspace.ls` and `Workspace.get` are allowed. */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { method?: unknown; params?: unknown };
    const { method, params } = body;

    if (typeof method !== "string" || !method) {
      return NextResponse.json(
        { error: "method is required" },
        { status: 400 },
      );
    }

    if (!allowedMethods.has(method)) {
      return NextResponse.json(
        { error: "Method not allowed for public access" },
        { status: 403 },
      );
    }

    const authToken = (await readAuthSession())?.token;

    const response = await postWorkspaceRpc(method, params, authToken);

    if (!response.ok) {
      return await workspaceErrorReply(response, "Public workspace API error");
    }

    const data: unknown = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Public workspace API error:", error);
    return upstreamFailureResponse(error, upstreamServices.workspace);
  }
}
