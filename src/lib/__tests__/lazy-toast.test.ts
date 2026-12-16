import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { toast } from "sonner";

import { showToast } from "@/lib/lazy-toast";
import { valueImportsMatching } from "@/test-helpers/static-imports";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe("showToast", () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.success).mockClear();
  });

  it("shows a success toast with the message alone when no options are given", async () => {
    await expect(showToast("success", "Saved")).resolves.toBe(true);

    expect(toast.success).toHaveBeenCalledExactlyOnceWith("Saved");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows an error toast", async () => {
    await showToast("error", "Could not save");

    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Could not save");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("passes the options through to sonner", async () => {
    await showToast("success", "Saved", { closeButton: true });

    expect(toast.success).toHaveBeenCalledExactlyOnceWith("Saved", {
      closeButton: true,
    });
  });

  it("does not statically import sonner, so it stays out of the first load", () => {
    const filePath = resolve(__dirname, "../lazy-toast.ts");
    const source = readFileSync(filePath, "utf8");

    expect(
      valueImportsMatching(source, dirname(filePath), /^sonner(?:\/|$)/),
    ).toEqual([]);
    expect(source).toContain('import("sonner")');
  });
});
