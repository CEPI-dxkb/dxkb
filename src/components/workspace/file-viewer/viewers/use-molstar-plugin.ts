"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
// The site's overrides of Mol*'s skin load with the viewer, not in globals.css
// on every route. Imported before the skin so the skin still comes after them
// (as it did when they sat in globals.css), so a tie of equal specificity
// resolves as it used to.
import "@/styles/molstar-theme.css";
import "molstar/lib/mol-plugin-ui/skin/light.scss";
import type {
  PluginConfig,
  PluginConfigItem,
} from "molstar/lib/mol-plugin/config";
import type { PluginUIContext } from "molstar/lib/mol-plugin-ui/context";
import type { Color } from "molstar/lib/mol-util/color";

import type { StructureSource } from "@/lib/protein-structure-view/source";
import { formatUserFacingErrorMessage, noop } from "@/lib/utils";
import { loadMolstar } from "./molstar-loader";
import { readThemeBackground } from "./theme-background";
import { downloadStructure } from "./structure-download";

export type ViewerStatus = "loading" | "initializing" | "ready" | "error";

type MolstarRegionState = "full" | "hidden";

/** The buttons of the viewport's control strip a layout can switch off. */
export type MolstarViewportControl =
  | "settings"
  | "illumination"
  | "selectionMode"
  | "animation"
  | "xr";

export interface MolstarLayoutSpec {
  showControls: boolean;
  /** Viewport buttons to leave out; reset, screenshot, the controls panel and expand always stay. */
  hideControls?: readonly MolstarViewportControl[];
  /** One state for all four panels, or one per panel (the ones "Toggle Controls Panel" reveals). */
  regionState:
    | MolstarRegionState
    | Record<"left" | "top" | "right" | "bottom", MolstarRegionState>;
}

export interface UseMolstarPluginResult {
  containerRef: React.RefObject<HTMLDivElement | null>;
  status: ViewerStatus;
  errorMessage: string | undefined;
  resetError: () => void;
}

/**
 * Called with the plugin once its structure is shown, before the viewer reports
 * ready. A function it returns runs before that plugin is disposed (the
 * source changes, a Retry, unmount).
 */
export type MolstarPluginReady = (
  plugin: PluginUIContext,
) => (() => void) | undefined;

export interface UseMolstarPluginOptions {
  onPluginReady?: MolstarPluginReady;
}

interface MolstarPluginHandle {
  dispose: (opts?: object) => void;
}

/** Runs an `onPluginReady` cleanup; a throw there never keeps the plugin from being disposed. */
function releasePlugin(release: (() => void) | undefined): void {
  if (!release) return;
  try {
    release();
  } catch (releaseError) {
    console.error("Failed to release the Mol* plugin", releaseError);
  }
}

/** The canvas props that paint it in the theme's background; none where that could not be read. */
function themeCanvas(background: Color | undefined) {
  return background === undefined
    ? undefined
    : { renderer: { backgroundColor: background } };
}

/** The config entries that switch the named viewport buttons off. */
function viewportConfig(
  viewport: typeof PluginConfig.Viewport,
  hiddenKey: string,
): [PluginConfigItem, unknown][] {
  // A comma-joined key, not an array, so the hook can depend on it by value.
  const hidden = hiddenKey.split(",");
  const entries: [PluginConfigItem, unknown][] = [];
  if (hidden.includes("settings")) entries.push([viewport.ShowSettings, false]);
  if (hidden.includes("illumination")) {
    entries.push([viewport.ShowIllumination, false]);
  }
  if (hidden.includes("selectionMode")) {
    entries.push([viewport.ShowSelectionMode, false]);
  }
  if (hidden.includes("animation")) {
    entries.push([viewport.ShowAnimation, false]);
  }
  if (hidden.includes("xr")) entries.push([viewport.ShowXR, "never"]);
  return entries;
}

/** The state of each of the four panels, whichever form the layout gave. */
function panelStates(regionState: MolstarLayoutSpec["regionState"]) {
  return typeof regionState === "string"
    ? {
        left: regionState,
        top: regionState,
        right: regionState,
        bottom: regionState,
      }
    : regionState;
}

/**
 * dispose() can throw on a partially initialised plugin; swallow it so it never masks
 * the original error.
 */
function disposePlugin(plugin: MolstarPluginHandle | null): void {
  if (!plugin) return;
  try {
    plugin.dispose();
  } catch (disposeError) {
    console.error("Failed to dispose Mol* plugin", disposeError);
  }
}

export function useMolstarPlugin(
  source: StructureSource,
  layout: MolstarLayoutSpec,
  options: UseMolstarPluginOptions = {},
): UseMolstarPluginResult {
  const containerRef = useRef<HTMLDivElement>(null);
  const pluginRef = useRef<MolstarPluginHandle | null>(null);
  const [status, setStatus] = useState<ViewerStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string>();
  const [retryCount, setRetryCount] = useState(0);
  // Primitives, so a layout a caller builds inline does not rebuild the plugin on
  // every render.
  const { left, top, right, bottom } = panelStates(layout.regionState);
  const hiddenControls = (layout.hideControls ?? []).join(",");
  // An effect event, so a caller's new callback on each render does not
  // rebuild the plugin; the latest one is called.
  const { onPluginReady } = options;
  const notifyPluginReady = useEffectEvent((plugin: PluginUIContext) =>
    onPluginReady === undefined ? undefined : onPluginReady(plugin),
  );

  useEffect(() => {
    // isDisposed is a function call so TypeScript cannot narrow it to false after a guard;
    // cleanup can set it at any await boundary.
    const lifecycle: { disposed: boolean; release?: () => void } = {
      disposed: false,
    };
    const isDisposed = (): boolean => lifecycle.disposed;
    const downloadController = new AbortController();

    async function init() {
      setStatus("loading");
      setErrorMessage(undefined);

      if (!source.url || !containerRef.current) return;

      // The no-op catch only keeps the download from being reported as unhandled while
      // Mol* loads; its failure is handled where awaited below.
      const download = downloadStructure(
        {
          url: source.url,
          format: source.format,
          label: source.label,
          kind: source.kind,
        },
        downloadController.signal,
      );
      download.catch(noop);

      // Computed outside the try: a ternary inside it makes the React Compiler skip this
      // hook.
      const format = source.format === "bcif" ? "mmcif" : source.format;
      const background = readThemeBackground(containerRef.current);
      const regionState = { left, top, right, bottom };

      try {
        const {
          createPluginUI,
          renderReact18,
          DefaultPluginUISpec,
          PluginConfig: molstarConfig,
        } = await loadMolstar();

        if (isDisposed()) return;
        setStatus("initializing");

        const spec = {
          ...DefaultPluginUISpec(),
          layout: {
            initial: {
              isExpanded: false,
              showControls: layout.showControls,
              controlsDisplay: "reactive" as const,
              regionState,
            },
          },
          components: {
            remoteState: "none" as const,
          },
          config: viewportConfig(molstarConfig.Viewport, hiddenControls),
          canvas3d: themeCanvas(background),
        };

        const plugin = await createPluginUI({
          target: containerRef.current,
          render: renderReact18,
          spec,
        });

        if (isDisposed()) {
          disposePlugin(plugin);
          return;
        }

        pluginRef.current = plugin;

        const contents = await download;
        if (isDisposed()) return;
        const data = await plugin.builders.data.rawData(
          { data: contents, label: source.label },
          { state: { isGhost: true } },
        );
        const trajectory = await plugin.builders.structure.parseTrajectory(
          data,
          format,
        );
        await plugin.builders.structure.hierarchy.applyPreset(
          trajectory,
          "default",
        );

        if (isDisposed()) return;
        lifecycle.release = notifyPluginReady(plugin);
        setStatus("ready");
      } catch (err) {
        if (isDisposed()) return;
        releasePlugin(lifecycle.release);
        lifecycle.release = undefined;
        // Dispose immediately so the scarce WebGL context is released while the error
        // shows; clearing the ref makes the final cleanup a no-op for this instance.
        disposePlugin(pluginRef.current);
        pluginRef.current = null;
        setErrorMessage(
          formatUserFacingErrorMessage(err, "Failed to load structure"),
        );
        setStatus("error");
      }
    }

    void init();

    return () => {
      // Set disposed before disposing so a concurrent init() continuation skips its own
      // dispose.
      lifecycle.disposed = true;
      downloadController.abort();
      releasePlugin(lifecycle.release);
      lifecycle.release = undefined;
      disposePlugin(pluginRef.current);
      pluginRef.current = null;
    };
  }, [
    source.url,
    source.format,
    source.label,
    source.kind,
    layout.showControls,
    left,
    top,
    right,
    bottom,
    hiddenControls,
    retryCount,
  ]);

  const isReady = status === "ready";
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !isReady) return;

    let rafId = 0;

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        (
          pluginRef.current as {
            canvas3d?: { handleResize?: () => void };
          } | null
        )?.canvas3d?.handleResize?.();
      });
    });

    try {
      // device-pixel-content-box gives exact device-pixel dimensions, avoiding rounding
      // from clientWidth * devicePixelRatio.
      observer.observe(container, {
        box: "device-pixel-content-box" as ResizeObserverBoxOptions,
      });
    } catch {
      observer.observe(container);
    }

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isReady]);

  // The canvas follows a theme change made while the viewer is open.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !isReady) return;
    const observer = new MutationObserver(() => {
      const background = readThemeBackground(container);
      if (background === undefined) return;
      (
        pluginRef.current as {
          canvas3d?: { setProps?: (props: object) => void };
        } | null
      )?.canvas3d?.setProps?.({ renderer: { backgroundColor: background } });
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });
    return () => {
      observer.disconnect();
    };
  }, [isReady]);

  const resetError = () => {
    setErrorMessage(undefined);
    setRetryCount((c) => c + 1);
  };

  return { containerRef, status, errorMessage, resetError };
}
