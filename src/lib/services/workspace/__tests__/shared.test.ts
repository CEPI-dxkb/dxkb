import {
  getWorkspaceMetadata,
} from "@/lib/services/workspace/shared";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler, type JsonRpcAnswer } from "@/test-helpers/jsonrpc";

/** Answers the workspace proxy's `Workspace.get` with `result` and returns the calls it received. */
function answerWorkspaceGet(result: JsonRpcAnswer) {
  const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
    "Workspace.get": result,
  });
  server.use(handler);
  return calls;
}

describe("shared workspace functions", () => {
  describe("getWorkspaceMetadata", () => {
    it("returns empty array for empty array of paths", async () => {
      const calls = answerWorkspaceGet([["some-metadata"]]);

      const result = await getWorkspaceMetadata([]);

      expect(result).toEqual([]);
      expect(calls).toEqual([]);
    });

    it("sends the paths as given, so a name holding % reaches the Workspace unchanged", async () => {
      const metadata = [["some-metadata"]];
      const calls = answerWorkspaceGet(metadata);

      const result = await getWorkspaceMetadata([
        "/owner@bvbrc/a%20b",
        "/owner@bvbrc/50%",
      ]);

      expect(calls.map((call) => call.params)).toEqual([
        [
          {
            objects: ["/owner@bvbrc/a%20b", "/owner@bvbrc/50%"],
            metadata_only: true,
          },
        ],
      ]);
      expect(result).toEqual(metadata);
    });
  });
});
