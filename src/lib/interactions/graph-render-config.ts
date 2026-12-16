import type Graph from "graphology";
import type Sigma from "sigma";
import { DEPTHLESS_STYLES } from "sigma";
import { layerPlain, pathLine } from "sigma/rendering";
import type { PrimitivesDeclaration, SigmaOptions } from "sigma/types";

import {
  colors,
  edgeDimColor,
  edgeHoverColor,
  nodeDimColor,
} from "./graph-theme";

/** Graphology's attribute record (`graphology-types` is not a direct dependency). */
export type Attrs = ReturnType<Graph["getNodeAttributes"]>;

/**
 * No graph-level state (react-sigma's default slot type): every highlight, the dim included, is per
 * item, because Sigma re-evaluates every item of a graph-state style whenever any flag flips, and
 * each pan, zoom and hover flips one.
 */
export type GraphLevelState = unknown;

/**
 * Per-node highlight flags set by `syncRenderState`; hover is Sigma's built-in `isHovered`.
 * `isPill` marks a lone selected node, whose label stays in the white pill.
 */
export interface GraphNodeState {
  isSelected: boolean;
  isPill: boolean;
  isFocus: boolean;
  isDimmed: boolean;
}

/** Per-edge highlight flags; hover is Sigma's built-in `isHovered` (edge events are on). */
export interface GraphEdgeState {
  isSelected: boolean;
  isFocus: boolean;
  isDimmed: boolean;
}

/**
 * Straight edges only, so a self-interaction draws as a zero-length line. Depth layers draw in
 * array order: every edge sits under every node, and base and dimmed items sit under the focus,
 * under the selected and hovered ones; `edges`, `topEdges`, `nodes` and `topNodes` keep Sigma's
 * default names.
 */
export const primitives = {
  edges: { paths: [pathLine()], layers: [layerPlain()] },
  depthLayers: [
    "edges",
    "focusEdges",
    "topEdges",
    "nodes",
    "focusNodes",
    "topNodes",
  ],
} as const satisfies PrimitivesDeclaration;

export type GraphPrimitives = typeof primitives;

export type GraphSigmaOptions = SigmaOptions<
  Attrs,
  Attrs,
  Attrs,
  GraphNodeState,
  GraphEdgeState,
  GraphLevelState,
  GraphPrimitives
>;

export type GraphSigma = Sigma<
  Attrs,
  Attrs,
  Attrs,
  GraphNodeState,
  GraphEdgeState,
  GraphLevelState,
  GraphPrimitives
>;

// Sigma's hover pill is white, so a label inside it is dark in every theme.
const pillLabelColor = "#000";

/**
 * Highlights are `whenState` rules (later rules win; see docs/architecture.md → Views & organism
 * landing), so they reach the exported PNG and Sigma re-evaluates only changed items, not on every
 * pan, zoom and hover. Build once per canvas: `SigmaContainer` rebuilds Sigma, dropping item
 * state, whenever its `options` differ.
 */
export function buildSigmaOptions(): GraphSigmaOptions {
  return {
    settings: {
      renderEdgeLabels: false,
      enableEdgeEvents: true,
      // v3 sizes: a node's `size` is screen pixels at the default zoom, not layout units.
      itemSizesReference: "screen",
      // Sigma 4's default (1.7) would draw the 1px mesh and the 1.5px focus edges alike.
      minEdgeThickness: 1,
      // No camera rotation: the `cam=` URL stores no angle. Right-drag is `enableCameraMouseRotation`;
      // `enableCameraRotation` (default true) is what lets a two-finger twist turn the camera.
      enableCameraRotation: false,
      enableCameraMouseRotation: false,
    },
    primitives,
    customNodeState: {
      isSelected: false,
      isPill: false,
      isFocus: false,
      isDimmed: false,
    },
    customEdgeState: { isSelected: false, isFocus: false, isDimmed: false },
    styles: {
      // DEPTHLESS_STYLES: Sigma's defaults (attribute bindings, hover pill) without its depth
      // rules, which assume the four default layers; depth is assigned below.
      nodes: [
        DEPTHLESS_STYLES.nodes,
        {
          labelColor: { attribute: "labelColor" },
          // v3's label font (Sigma 4 defaults to 12px sans-serif, whose `|` in `fig|…` is
          // hairline-thin), and a pill shaped like v3's: text close to the box, and a shadow
          // about as soft as v3's canvas `shadowBlur: 8` (Sigma 4's default is twice as heavy).
          labelFont: "Arial",
          labelSize: 14,
          backdropLabelPadding: 2,
          backdropShadowBlur: 7,
        },
        { whenState: "isFocus", then: { depth: "focusNodes" } },
        {
          whenState: "isDimmed",
          then: { color: nodeDimColor, labelVisibility: "hidden" },
        },
        {
          whenState: "isSelected",
          then: { color: colors.selected, depth: "topNodes" },
        },
        {
          whenState: "isPill",
          then: {
            labelVisibility: "visible",
            backdropVisibility: "visible",
            labelColor: pillLabelColor,
          },
        },
        {
          whenState: "isHovered",
          then: { labelColor: pillLabelColor, depth: "topNodes" },
        },
      ],
      edges: [
        DEPTHLESS_STYLES.edges,
        { whenState: "isDimmed", then: { color: edgeDimColor } },
        {
          whenState: "isFocus",
          then: {
            color: { attribute: "focusColor" },
            size: 1.5,
            depth: "focusEdges",
          },
        },
        {
          whenState: "isHovered",
          then: { color: edgeHoverColor, size: 2, depth: "topEdges" },
        },
        {
          whenState: "isSelected",
          then: { color: colors.edgeSelected, size: 2, depth: "topEdges" },
        },
      ],
    },
  };
}
