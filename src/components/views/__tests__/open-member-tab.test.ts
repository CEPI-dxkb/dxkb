import { openMemberTab } from "../open-member-tab";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("openMemberTab", () => {
  it("opens the destination in a new tab and cuts the tab off from this page", () => {
    const opened: { opener: Window | null } = { opener: window };
    const open = vi.fn(() => opened);
    vi.stubGlobal("open", open);
    const onError = vi.fn();

    openMemberTab("/genome/83332.12", "genome", onError);

    expect(open).toHaveBeenCalledExactlyOnceWith("/genome/83332.12", "_blank");
    expect(opened.opener).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports a blocked pop-up through onError, naming what was selected", () => {
    vi.stubGlobal(
      "open",
      vi.fn(() => null),
    );
    const onError = vi.fn();

    openMemberTab("/genome/83332.12", "genome", onError);

    expect(onError).toHaveBeenCalledExactlyOnceWith(
      "Allow pop-ups to open the selected genome.",
    );
  });
});
