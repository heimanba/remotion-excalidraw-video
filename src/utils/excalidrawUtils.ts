import { staticFile } from "remotion";
import {
  exportToSvg,
  restoreElements,
  getNonDeletedElements,
} from "@excalidraw/excalidraw";
import type { NonDeletedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { animateSvg } from "excalidraw-animate";
import { VISUAL_CONFIG, THEME_COLORS } from "../config/visualConfig";

// Re-export for backward compatibility
export { VISUAL_CONFIG, THEME_COLORS };

// Convenience export for background colors
export const THEME_BACKGROUND_COLORS = {
  light: THEME_COLORS.light.background,
  dark: THEME_COLORS.dark.background,
} as const;

export type ExcalidrawData = {
  type: "excalidraw";
  version: number;
  source: string;
  elements: unknown[];
  appState?: {
    viewBackgroundColor?: string;
  };
  files?: Record<string, unknown>;
};

export type ExcalidrawElementWithCustomData = NonDeletedExcalidrawElement & {
  customData?: {
    animate?: {
      order?: number;
      duration?: number;
    };
  };
};

/**
 * Apply theme adjustments to SVG
 * Note: Since Excalidraw files are already designed with the correct theme colors
 * from visualConfig.ts, no color transformation is needed.
 */
export const applyThemeToSvg = (
  svg: SVGSVGElement,
  _theme: "light" | "dark"
): SVGSVGElement => {
  // No transformation needed - Excalidraw files already use correct theme colors
  return svg;
};

/**
 * Extract animation value from element (order or duration)
 */
export const extractAnimateValue = (
  element: ExcalidrawElementWithCustomData,
  key: "order" | "duration"
): number | undefined => {
  // Check customData.animate first (new format)
  if (element.customData?.animate?.[key] !== undefined) {
    return element.customData.animate[key];
  }
  // Also check for the old ID-based format for backwards compatibility
  const match = element.id?.match(
    new RegExp(`animate${key === "order" ? "Order" : "Duration"}:(-?\\d+)`)
  );
  return match ? Number(match[1]) : undefined;
};

/**
 * Extract animation order from element
 */
export const extractAnimateOrder = (
  element: ExcalidrawElementWithCustomData
): number => {
  return extractAnimateValue(element, "order") ?? 0;
};

/**
 * Sort elements by their animation order
 */
export const sortElementsByAnimateOrder = (
  elements: readonly NonDeletedExcalidrawElement[]
): NonDeletedExcalidrawElement[] => {
  return [...elements].sort((a, b) => {
    const aOrder = extractAnimateOrder(a as ExcalidrawElementWithCustomData);
    const bOrder = extractAnimateOrder(b as ExcalidrawElementWithCustomData);
    return aOrder - bOrder;
  });
};

/**
 * Load and process Excalidraw file
 */
export const loadExcalidrawData = async (
  excalidrawFile: string,
  theme: "light" | "dark" = "light",
  options: {
    backgroundColor?: string;
    exportPadding?: number;
    startMs?: number;
  } = {}
): Promise<{ svg: SVGSVGElement; finishedMs: number }> => {
  const {
    backgroundColor = theme === "dark"
      ? THEME_BACKGROUND_COLORS.dark
      : THEME_BACKGROUND_COLORS.light,
    exportPadding = 30,
    startMs = 0,
  } = options;

  const response = await fetch(staticFile(excalidrawFile));
  if (!response.ok) {
    throw new Error(`Failed to load ${excalidrawFile}`);
  }

  const data: ExcalidrawData = await response.json();

  if (data.type !== "excalidraw") {
    throw new Error("Invalid Excalidraw file format");
  }

  const elements = restoreElements(
    data.elements as NonDeletedExcalidrawElement[],
    null
  );
  const nonDeletedElements = getNonDeletedElements(elements);
  const sortedElements = sortElementsByAnimateOrder(nonDeletedElements);

  const svg = await exportToSvg({
    elements: sortedElements,
    files: data.files || {},
    appState: {
      viewBackgroundColor: backgroundColor,
    },
    exportPadding,
  });

  const themedSvg = applyThemeToSvg(svg, theme);

  const result = animateSvg(
    themedSvg,
    sortedElements as NonDeletedExcalidrawElement[],
    {
      startMs,
    }
  );

  return { svg: themedSvg, finishedMs: result.finishedMs };
};
