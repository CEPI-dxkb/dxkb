import { loadOnce } from "../load-once";

describe("loadOnce", () => {
  it("shares one load between every call", async () => {
    const load = vi.fn(() => Promise.resolve("module"));
    const get = loadOnce(load);

    const first = get();

    expect(get()).toBe(first);
    await expect(first).resolves.toBe("module");
    await expect(get()).resolves.toBe("module");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("drops a failed load, so the next call tries again", async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("Failed to load chunk"))
      .mockResolvedValueOnce("module");
    const get = loadOnce(load);

    await expect(get()).rejects.toThrow("Failed to load chunk");
    await expect(get()).resolves.toBe("module");
    expect(load).toHaveBeenCalledTimes(2);
  });
});
