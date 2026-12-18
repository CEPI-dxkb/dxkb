import {
  getFavoritesFilePath,
  getPreferencesDirPath,
  loadFavorites,
  toggleFavorite,
} from "@/lib/services/workspace/favorites";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler, type JsonRpcAnswer } from "@/test-helpers/jsonrpc";

const favoritesPath = "/user@bvbrc/home/.preferences/favorites.json";

/** Answers the workspace proxy's JSON-RPC methods and returns the calls it received. */
function answerWorkspace(answers: Record<string, JsonRpcAnswer>) {
  const { handler, calls } = jsonRpcHandler("/api/services/workspace", answers);
  server.use(handler);
  return calls;
}

describe("favorites", () => {
  describe("getFavoritesFilePath", () => {
    it("returns correct path for userId with leading slash", () => {
      expect(getFavoritesFilePath("/user@bvbrc")).toBe(
        "/user@bvbrc/home/.preferences/favorites.json",
      );
    });
  });

  describe("getPreferencesDirPath", () => {
    it.each([
      ["without leading slash", "user@bvbrc"],
      ["with leading slash", "/user@bvbrc"],
    ])("returns correct path for userId %s", (_label, userId) => {
      expect(getPreferencesDirPath(userId)).toBe(
        "/user@bvbrc/home/.preferences",
      );
    });
  });

  describe("loadFavorites", () => {
    it("returns empty array for empty userId", async () => {
      const calls = answerWorkspace({ "Workspace.get": [] });

      const result = await loadFavorites("");

      expect(result).toEqual([]);
      expect(calls).toEqual([]);
    });

    it("returns empty array when JSON has no folders key", async () => {
      const content = JSON.stringify({ other: "data" });
      const calls = answerWorkspace({
        "Workspace.get": [[[["meta-data"], content]]],
      });

      const result = await loadFavorites("user@bvbrc");

      expect(result).toEqual([]);
      expect(calls.map((call) => call.params)).toEqual([
        [{ objects: [favoritesPath], metadata_only: false }],
      ]);
    });
  });

  describe("toggleFavorite", () => {
    it("removes folder when present and returns false", async () => {
      const existingContent = JSON.stringify({
        folders: [
          "/user@bvbrc/home/folder1",
          "/user@bvbrc/home/folder2",
        ],
      });
      const calls = answerWorkspace({
        // The favorites file, then the .preferences folder check (metadata only), which finds the folder.
        "Workspace.get": (call) =>
          (call.params[0] as { metadata_only?: boolean }).metadata_only
            ? [[["dir-entry"]]]
            : [[[[null], existingContent]]],
        "Workspace.create": [[]],
      });

      const result = await toggleFavorite(
        "user@bvbrc",
        "/user@bvbrc/home/folder1",
      );

      expect(result).toBe(false);
      const writes = calls
        .filter((call) => call.method === "Workspace.create")
        .map((call) => call.params[0] as { objects: [string, string, object, string][] });
      expect(writes).toEqual([
        { objects: [[favoritesPath, "json", {}, expect.any(String)]], overwrite: 1 },
      ]);
      expect(JSON.parse(writes[0]?.objects[0]?.[3] ?? "")).toEqual({
        folders: ["/user@bvbrc/home/folder2"],
      });
    });

    it.each([
      ["userId", "", "/user@bvbrc/home/folder"],
      ["folderPath", "user@bvbrc", ""],
    ])("throws when %s is empty", async (_label, userId, folderPath) => {
      await expect(toggleFavorite(userId, folderPath)).rejects.toThrow(
        "User and folder path are required.",
      );
    });
  });
});
