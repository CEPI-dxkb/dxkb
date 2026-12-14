import { toast } from "sonner";
import { copyText, writeClipboard } from "../clipboard";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("copyText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the failure toast instead of throwing when the page has no clipboard (an insecure context)", async () => {
    vi.stubGlobal("navigator", {});

    expect(() => {
      copyText("Parameters", "{}");
    }).not.toThrow();

    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Could not copy to the clipboard: the page has no clipboard access (it needs a secure connection)",
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows the browser's own reason when the write is rejected", async () => {
    const writeText = vi
      .fn()
      .mockRejectedValue(new Error("Write permission denied."));
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    copyText("Parameters", "{}");

    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Could not copy to the clipboard: Write permission denied.",
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("names only the failed action when the rejection carries no message", async () => {
    const writeText = vi.fn().mockRejectedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    copyText("Parameters", "{}");

    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "Could not copy to the clipboard.",
      );
    });
  });

  it("writes in the same task as the call, so the click's user activation still applies", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    copyText("Parameters", "{}");

    expect(writeText).toHaveBeenCalledWith("{}");
    await vi.waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "Parameters copied to clipboard",
      );
    });
  });
});

describe("writeClipboard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects with the reason when the page has no clipboard (an insecure context)", async () => {
    vi.stubGlobal("navigator", {});

    await expect(writeClipboard("{}")).rejects.toThrow(
      "the page has no clipboard access (it needs a secure connection)",
    );
  });

  it("writes in the same task as the call, and settles with the write", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    const written = writeClipboard("{}");

    expect(writeText).toHaveBeenCalledWith("{}");
    await expect(written).resolves.toBeUndefined();
  });

  it("rejects with the browser's own reason when the write is refused", async () => {
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error("Write permission denied.")),
      },
    });

    await expect(writeClipboard("{}")).rejects.toThrow("Write permission denied.");
  });
});
