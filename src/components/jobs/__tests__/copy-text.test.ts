import { toast } from "sonner";
import { copyText } from "../copy-text";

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
        "Could not copy to the clipboard",
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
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
