import { showToast } from "@/lib/lazy-toast";

// The chunk that holds `sonner` failed to download.
vi.mock("sonner", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

describe("showToast when the sonner chunk cannot load", () => {
  it("resolves false instead of rejecting, so a missing toast cannot cancel the caller's work", async () => {
    await expect(showToast("success", "Saved")).resolves.toBe(false);
    await expect(
      showToast("error", "Could not save", { closeButton: true }),
    ).resolves.toBe(false);
  });
});
