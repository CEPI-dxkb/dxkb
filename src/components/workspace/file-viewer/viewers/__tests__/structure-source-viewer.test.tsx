import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { StructureSource } from "@/lib/protein-structure-view/source";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

class ResizeObserverStub {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  callback: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.callback = cb;
  }
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

const mockDispose = vi.fn();
const mockDownload = vi.fn<(url: string) => Response | Promise<Response>>();
const mockRawData = vi.fn(({ data }: { data: unknown }) => Promise.resolve(data));
const mockParseTrajectory = vi.fn();
const mockApplyPreset = vi.fn();
const mockHandleResize = vi.fn();
const mockSetProps = vi.fn();
const mockReadBackground = vi.fn<() => number | undefined>(() => 0x171717);

const mockPlugin = {
  dispose: mockDispose,
  canvas3d: { handleResize: mockHandleResize, setProps: mockSetProps },
  builders: {
    data: { rawData: mockRawData },
    structure: {
      parseTrajectory: mockParseTrajectory,
      hierarchy: { applyPreset: mockApplyPreset },
    },
  },
};

vi.mock("molstar/lib/mol-plugin-ui", () => ({
  createPluginUI: vi.fn(() => Promise.resolve(mockPlugin)),
}));

vi.mock("molstar/lib/mol-plugin-ui/react18", () => ({
  renderReact18: vi.fn(),
}));

vi.mock("molstar/lib/mol-plugin-ui/spec", () => ({
  DefaultPluginUISpec: vi.fn(() => ({})),
}));

vi.mock("molstar/lib/mol-plugin/config", () => ({
  PluginConfig: {
    Viewport: {
      ShowSettings: { key: "settings" },
      ShowIllumination: { key: "illumination" },
      ShowSelectionMode: { key: "selectionMode" },
      ShowAnimation: { key: "animation" },
      ShowXR: { key: "xr" },
    },
  },
}));

vi.mock("../theme-background", () => ({
  readThemeBackground: () => mockReadBackground(),
}));

vi.mock("molstar/lib/mol-plugin-ui/skin/light.scss", () => ({}));

import { StructureSourceViewer } from "../structure-source-viewer";

function requestedUrl(url: string): string {
  const parsed = new URL(url);
  return parsed.origin === window.location.origin
    ? `${parsed.pathname}${parsed.search}`
    : url;
}

function routeFailure(error: string, status = 503): Response {
  return HttpResponse.json({ error, code: "service_unavailable" }, { status });
}

const testLayout = { showControls: false, regionState: "hidden" } as const;

function directSource(
  overrides: Partial<StructureSource> = {},
): StructureSource {
  return {
    url: "https://structures.example/model.cif",
    format: "mmcif",
    label: "model.cif",
    kind: "url",
    ...overrides,
  };
}

describe("StructureSourceViewer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReadBackground.mockReturnValue(0x171717);
    server.use(
      http.get("*", ({ request }) => mockDownload(requestedUrl(request.url))),
    );
    mockDownload.mockImplementation(() => new Response("mock-data"));
    mockParseTrajectory.mockResolvedValue("mock-trajectory");
    mockApplyPreset.mockResolvedValue(undefined);
  });

  afterEach(() => {
    // Set by the theme-change test; cleared here so a failure there cannot leak it.
    document.documentElement.removeAttribute("data-theme");
  });

  it("loads a direct URL using the source format", async () => {
    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(mockDownload).toHaveBeenCalledWith(
        "https://structures.example/model.cif",
      );
      expect(mockRawData).toHaveBeenCalledWith(
        { data: "mock-data", label: "model.cif" },
        { state: { isGhost: true } },
      );
      expect(mockParseTrajectory).toHaveBeenCalledWith("mock-data", "mmcif");
    });
  });

  it("falls back to the next source after a load failure", async () => {
    mockDownload
      .mockImplementationOnce(() => routeFailure("BV-BRC unavailable"))
      .mockImplementationOnce(() => new Response("fallback-data"));

    render(
      <StructureSourceViewer
        source={directSource({
          url: "/api/structure/model.pdb",
          format: "pdb",
        })}
        sources={[
          directSource({ url: "/api/structure/model.pdb", format: "pdb" }),
          directSource({ url: "https://files.rcsb.org/download/1ABC.cif" }),
        ]}
        layout={testLayout}
      />,
    );

    await waitFor(() => {
      expect(mockDownload).toHaveBeenNthCalledWith(
        1,
        "/api/structure/model.pdb",
      );
      expect(mockDownload).toHaveBeenNthCalledWith(
        2,
        "https://files.rcsb.org/download/1ABC.cif",
      );
      expect(mockParseTrajectory).toHaveBeenCalledWith(
        "fallback-data",
        "mmcif",
      );
    });
  });

  it("announces why the file did not download instead of Mol*'s \"Invalid data cell.\"", async () => {
    mockDownload.mockImplementationOnce(() =>
      routeFailure(
        "The BV-BRC workspace service did not respond (timed out after 30 s).",
        504,
      ),
    );

    render(
      <StructureSourceViewer
        source={directSource({
          url: "/api/workspace/view/6VXX",
          format: "pdb",
          label: "6VXX",
          kind: "workspace",
        })}
        layout={testLayout}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not download 6VXX from your workspace: The BV-BRC workspace service did not respond (timed out after 30 s) (HTTP 504).",
      );
    });
    expect(mockRawData).not.toHaveBeenCalled();
    expect(mockParseTrajectory).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("restarts the fallback chain when retrying after all sources fail", async () => {
    const user = userEvent.setup();
    mockDownload
      .mockImplementationOnce(() => routeFailure("BV-BRC unavailable"))
      .mockImplementationOnce(() => routeFailure("RCSB unavailable"))
      .mockImplementationOnce(() => new Response("retry-data"));

    render(
      <StructureSourceViewer
        source={directSource({
          url: "/api/structure/model.pdb",
          format: "pdb",
        })}
        sources={[
          directSource({ url: "/api/structure/model.pdb", format: "pdb" }),
          directSource({ url: "https://files.rcsb.org/download/1ABC.cif" }),
        ]}
        layout={testLayout}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not download model.cif: RCSB unavailable (HTTP 503).",
      );
    });
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(mockDownload).toHaveBeenNthCalledWith(
        3,
        "/api/structure/model.pdb",
      );
    });
  });

  it("resets status and reloads when the source changes", async () => {
    let resolveSecondDownload: ((value: string) => void) | undefined;
    mockDownload
      .mockImplementationOnce(() => new Response("first-data"))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSecondDownload = (body) => {
              resolve(new Response(body));
            };
          }),
      );

    const { rerender } = render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(mockApplyPreset).toHaveBeenCalledTimes(1);
    });

    rerender(
      <StructureSourceViewer
        source={directSource({
          url: "https://structures.example/next.bcif",
          format: "bcif",
          label: "next.bcif",
        })}
        layout={testLayout}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByText("Initializing structure\u2026"),
      ).toBeInTheDocument();
      expect(mockDispose).toHaveBeenCalledTimes(1);
      expect(mockDownload).toHaveBeenLastCalledWith(
        "https://structures.example/next.bcif",
      );
    });

    resolveSecondDownload?.("second-data");
    await waitFor(() => {
      expect(mockParseTrajectory).toHaveBeenCalledTimes(2);
    });
    const [contents, format] = mockParseTrajectory.mock.lastCall as [
      ArrayLike<number>,
      string,
    ];
    expect(typeof contents).not.toBe("string");
    // Compared as numbers: the response's bytes come from another realm than jsdom's
    // TextEncoder.
    expect(Array.from(contents)).toEqual(
      Array.from(new TextEncoder().encode("second-data")),
    );
    expect(format).toBe("mmcif");
  });

  it("resets status and disposes the failed plugin before retrying", async () => {
    const user = userEvent.setup();
    let resolveRetryDownload: ((value: string) => void) | undefined;
    mockDownload
      .mockImplementationOnce(() => HttpResponse.error())
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRetryDownload = (body) => {
              resolve(new Response(body));
            };
          }),
      );

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /^Could not download model\.cif: \S/,
      );
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(
        screen.getByText("Initializing structure\u2026"),
      ).toBeInTheDocument();
      expect(mockDispose).toHaveBeenCalledTimes(1);
      expect(mockDownload).toHaveBeenCalledTimes(2);
    });

    resolveRetryDownload?.("retry-data");
    await waitFor(() => {
      expect(mockParseTrajectory).toHaveBeenLastCalledWith(
        "retry-data",
        "mmcif",
      );
    });
  });

  it("passes the layout spec through to createPluginUI", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(createPluginUI).toHaveBeenCalledWith(
        expect.objectContaining({
          spec: expect.objectContaining({
            layout: expect.objectContaining({
              initial: expect.objectContaining({
                showControls: false,
                regionState: expect.objectContaining({
                  left: "hidden",
                  right: "hidden",
                }) as Record<string, string>,
              }) as Record<string, unknown>,
            }) as Record<string, unknown>,
          }) as Record<string, unknown>,
        }) as Record<string, unknown>,
      );
    });
  });

  it("takes one state per panel when the layout names them", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    const layout = {
      showControls: false,
      regionState: {
        left: "hidden",
        top: "full",
        right: "full",
        bottom: "hidden",
      },
    } as const;

    render(<StructureSourceViewer source={directSource()} layout={layout} />);

    await waitFor(() => {
      expect(createPluginUI).toHaveBeenCalledWith(
        expect.objectContaining({
          spec: expect.objectContaining({
            layout: expect.objectContaining({
              initial: expect.objectContaining({
                regionState: {
                  left: "hidden",
                  top: "full",
                  right: "full",
                  bottom: "hidden",
                },
              }) as Record<string, unknown>,
            }) as Record<string, unknown>,
          }) as Record<string, unknown>,
        }) as Record<string, unknown>,
      );
    });
  });

  it("switches off the viewport buttons a layout leaves out, and no others", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    const layout = {
      showControls: false,
      regionState: "hidden",
      hideControls: ["settings", "animation", "xr"],
    } as const;

    render(<StructureSourceViewer source={directSource()} layout={layout} />);

    await waitFor(() => {
      expect(createPluginUI).toHaveBeenCalledWith(
        expect.objectContaining({
          spec: expect.objectContaining({
            config: [
              [{ key: "settings" }, false],
              [{ key: "animation" }, false],
              [{ key: "xr" }, "never"],
            ],
          }) as Record<string, unknown>,
        }) as Record<string, unknown>,
      );
    });
  });

  it("keeps the plugin when a layout built inline renders again with the same values", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    const inlineLayout = () =>
      ({
        showControls: false,
        regionState: {
          left: "hidden",
          top: "full",
          right: "full",
          bottom: "hidden",
        },
        hideControls: ["settings", "xr"],
      }) as const;
    const source = directSource();

    const { rerender } = render(
      <StructureSourceViewer source={source} layout={inlineLayout()} />,
    );

    await waitFor(() => {
      expect(mockApplyPreset).toHaveBeenCalledTimes(1);
      expect(
        screen.queryByText("Initializing structure…"),
      ).not.toBeInTheDocument();
    });

    // A new object and a new array, equal to the first.
    rerender(<StructureSourceViewer source={source} layout={inlineLayout()} />);
    await settleBackgroundWork();

    expect(createPluginUI).toHaveBeenCalledTimes(1);
    expect(mockDispose).not.toHaveBeenCalled();
    expect(mockApplyPreset).toHaveBeenCalledTimes(1);
  });

  it("changes no viewport button when the layout names none", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(createPluginUI).toHaveBeenCalledWith(
        expect.objectContaining({
          spec: expect.objectContaining({ config: [] }) as Record<
            string,
            unknown
          >,
        }) as Record<string, unknown>,
      );
    });
  });

  it("paints the canvas in the theme's background, and again when the theme changes", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    mockReadBackground.mockReturnValue(0x171717);

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(createPluginUI).toHaveBeenCalledWith(
        expect.objectContaining({
          spec: expect.objectContaining({
            canvas3d: { renderer: { backgroundColor: 0x171717 } },
          }) as Record<string, unknown>,
        }) as Record<string, unknown>,
      );
    });
    // The theme observer attaches only once the viewer is ready, which is after
    // applyPreset resolves, so wait for the overlay to go.
    await waitFor(() => {
      expect(mockApplyPreset).toHaveBeenCalled();
      expect(
        screen.queryByText("Initializing structure…"),
      ).not.toBeInTheDocument();
    });

    mockReadBackground.mockReturnValue(0xfcfbf9);
    document.documentElement.setAttribute("data-theme", "dxkb-light");

    await waitFor(() => {
      expect(mockSetProps).toHaveBeenCalledWith({
        renderer: { backgroundColor: 0xfcfbf9 },
      });
    });
  });

  it("leaves the canvas as Mol* paints it where the theme's background cannot be read", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    mockReadBackground.mockReturnValue(undefined);

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(createPluginUI).toHaveBeenCalledWith(
        expect.objectContaining({
          spec: expect.objectContaining({ canvas3d: undefined }) as Record<
            string,
            unknown
          >,
        }) as Record<string, unknown>,
      );
    });
  });

  it("hands the plugin to onPluginReady once the structure is shown, and runs its cleanup before disposing on unmount", async () => {
    const order: string[] = [];
    const release = vi.fn(() => {
      order.push("release");
    });
    mockDispose.mockImplementation(() => {
      order.push("dispose");
    });
    const onPluginReady = vi.fn(() => {
      order.push(`ready after ${String(mockApplyPreset.mock.calls.length)} preset`);
      return release;
    });

    const { unmount } = render(
      <StructureSourceViewer
        source={directSource()}
        layout={testLayout}
        onPluginReady={onPluginReady}
      />,
    );

    await waitFor(() => {
      expect(onPluginReady).toHaveBeenCalledWith(mockPlugin);
    });
    await settleBackgroundWork();
    expect(onPluginReady).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    unmount();

    expect(release).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["ready after 1 preset", "release", "dispose"]);
    mockDispose.mockImplementation(() => undefined);
  });

  it("calls onPluginReady once per source, releasing the previous plugin first", async () => {
    const releases = [vi.fn(), vi.fn()];
    const onPluginReady = vi
      .fn()
      .mockReturnValueOnce(releases[0])
      .mockReturnValueOnce(releases[1]);

    const { rerender } = render(
      <StructureSourceViewer
        source={directSource()}
        layout={testLayout}
        onPluginReady={onPluginReady}
      />,
    );
    await waitFor(() => {
      expect(onPluginReady).toHaveBeenCalledTimes(1);
    });

    // A new callback on the same source neither rebuilds nor re-announces.
    const sameSourceCallback = vi.fn();
    rerender(
      <StructureSourceViewer
        source={directSource()}
        layout={testLayout}
        onPluginReady={sameSourceCallback}
      />,
    );
    await settleBackgroundWork();
    expect(sameSourceCallback).not.toHaveBeenCalled();
    expect(releases[0]).not.toHaveBeenCalled();

    rerender(
      <StructureSourceViewer
        source={directSource({
          url: "https://structures.example/next.cif",
          label: "next.cif",
        })}
        layout={testLayout}
        onPluginReady={onPluginReady}
      />,
    );

    await waitFor(() => {
      expect(onPluginReady).toHaveBeenCalledTimes(2);
    });
    expect(releases[0]).toHaveBeenCalledTimes(1);
    expect(releases[1]).not.toHaveBeenCalled();
  });

  it("does not call onPluginReady when the structure fails to load", async () => {
    mockApplyPreset.mockRejectedValueOnce(new Error("Unsupported file"));
    const onPluginReady = vi.fn();

    render(
      <StructureSourceViewer
        source={directSource()}
        layout={testLayout}
        onPluginReady={onPluginReady}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Unsupported file")).toBeInTheDocument();
    });
    expect(onPluginReady).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("disposes the plugin on unmount", async () => {
    const { unmount } = render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(mockApplyPreset).toHaveBeenCalled();
    });

    unmount();

    expect(mockDispose).toHaveBeenCalled();
  });

  it("shows error state when plugin initialization fails", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    vi.mocked(createPluginUI).mockRejectedValueOnce(
      new Error("WebGL not supported"),
    );

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(screen.getByText("WebGL not supported")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("disposes the plugin exactly once when the download fails", async () => {
    mockDownload.mockImplementationOnce(() => routeFailure("Network unavailable", 502));

    render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not download model.cif: Network unavailable (HTTP 502).",
      );
      expect(mockDispose).toHaveBeenCalledTimes(1);
    });

    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it("does not double-dispose when unmounted while the download is still pending", async () => {
    const { createPluginUI } = await import("molstar/lib/mol-plugin-ui");
    let failDownload: (() => void) | undefined;
    mockDownload.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          failDownload = () => {
            resolve(routeFailure("Network unavailable"));
          };
        }),
    );

    const { unmount } = render(
      <StructureSourceViewer source={directSource()} layout={testLayout} />,
    );

    await waitFor(() => {
      expect(mockDownload).toHaveBeenCalled();
      expect(createPluginUI).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByText("Initializing structure\u2026")).toBeInTheDocument();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    unmount();

    expect(mockDispose).toHaveBeenCalledTimes(1);

    // The in-flight download rejects after unmount; asserting the dispose count proves the
    // race is closed.
    failDownload?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mockDispose).toHaveBeenCalledTimes(1);
  });
});
