import { useEffect, useRef, useState } from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  continueRender,
  delayRender,
} from "remotion";
import {
  loadExcalidrawData,
  THEME_BACKGROUND_COLORS,
  THEME_COLORS,
  VISUAL_CONFIG,
} from "./utils/excalidrawUtils";

type ExcalidrawAnimationProps = {
  excalidrawFile: string;
  theme?: "light" | "dark";
};

// Calculate metadata to dynamically set video duration based on animation
export const calculateExcalidrawMetadata = async ({
  props,
}: {
  props: ExcalidrawAnimationProps;
}): Promise<{ durationInFrames: number; fps: number }> => {
  const { excalidrawFile, theme = "light" } = props;

  try {
    const { finishedMs } = await loadExcalidrawData(excalidrawFile, theme);

    // Add 1 second buffer at the end for a smooth finish
    const totalDurationMs = finishedMs + 1000;
    const fps = 30;
    const durationInFrames = Math.ceil((totalDurationMs / 1000) * fps);

    return {
      durationInFrames,
      fps,
    };
  } catch (error) {
    console.error("Failed to calculate metadata:", error);
    // Fallback to default duration
    return {
      durationInFrames: 180,
      fps: 30,
    };
  }
};

export const ExcalidrawAnimation: React.FC<ExcalidrawAnimationProps> = ({
  excalidrawFile,
  theme = "light",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const containerRef = useRef<HTMLDivElement>(null);
  const [handle] = useState(() => delayRender("Loading Excalidraw file"));
  const [svgState, setSvgState] = useState<{
    svg: SVGSVGElement;
    finishedMs: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadExcalidraw = async () => {
      try {
        const result = await loadExcalidrawData(excalidrawFile, theme);

        if (mounted) {
          setSvgState(result);
          continueRender(handle);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Unknown error");
          continueRender(handle);
        }
      }
    };

    loadExcalidraw();

    return () => {
      mounted = false;
    };
  }, [excalidrawFile, theme, handle]);

  // Control SVG animation based on current frame
  useEffect(() => {
    if (svgState?.svg && containerRef.current) {
      const svg = svgState.svg;
      const currentTimeMs = (frame / fps) * 1000;

      // Set the current time of the SVG animation
      svg.setCurrentTime(currentTimeMs / 1000); // SVG uses seconds

      // Ensure animations are playing
      svg.unpauseAnimations();
    }
  }, [frame, fps, svgState]);

  // Mount SVG to container
  useEffect(() => {
    if (svgState?.svg && containerRef.current) {
      const svg = svgState.svg;

      // Clear container
      while (containerRef.current.firstChild) {
        containerRef.current.removeChild(containerRef.current.firstChild);
      }

      // Add SVG to container
      containerRef.current.appendChild(svg);

      // Start animations from beginning
      svg.setCurrentTime(0);

      return () => {
        svg.remove();
      };
    }
  }, [svgState]);

  if (error) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: THEME_BACKGROUND_COLORS[theme],
          color: VISUAL_CONFIG.color_palette.error,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "monospace",
        }}
      >
        Error: {error}
      </AbsoluteFill>
    );
  }

  if (!svgState) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: THEME_BACKGROUND_COLORS[theme],
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: THEME_COLORS[theme].text,
        }}
      >
        Loading...
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill
      ref={containerRef}
      style={{
        backgroundColor: THEME_BACKGROUND_COLORS[theme],
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    />
  );
};