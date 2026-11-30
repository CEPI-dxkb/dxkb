import {
  getFavoritesFilePath,
  getPreferencesDirPath,
  loadFavorites,
  toggleFavorite,
} from "@/lib/services/workspace/favorites";

const { mockMakeRequest } = vi.hoisted(() => ({
  mockMakeRequest: vi.fn(),
}));

vi.mock("@/lib/services/workspace/client", () => ({
  workspaceApi: { makeRequest: mockMakeRequest },
}));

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
      const result = await loadFavorites("");

      expect(result).toEqual([]);
      expect(mockMakeRequest).not.toHaveBeenCalled();
    });

    it("returns empty array when JSON has no folders key", async () => {
      const content = JSON.stringify({ other: "data" });
      mockMakeRequest.mockResolvedValue([
        [[["meta-data"], content]],
      ]);

      const result = await loadFavorites("user@bvbrc");

      expect(result).toEqual([]);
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
      mockMakeRequest
        .mockResolvedValueOnce([[[[null], existingContent]]])
        .mockResolvedValueOnce([[["dir-entry"]]])
        .mockResolvedValueOnce([]);

      const result = await toggleFavorite(
        "user@bvbrc",
        "/user@bvbrc/home/folder1",
      );

      expect(result).toBe(false);

      const saveCall = mockMakeRequest.mock.calls[2] as [string, [{ objects: [unknown, string, unknown, string][] }]];
      const savedContent = JSON.parse(saveCall[1][0].objects[0][3]) as { folders: string[] };
      expect(savedContent.folders).not.toContain("/user@bvbrc/home/folder1");
      expect(savedContent.folders).toContain("/user@bvbrc/home/folder2");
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
