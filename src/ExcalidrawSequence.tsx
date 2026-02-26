import { useEffect, useRef, useState } from "react";
import {
  AbsoluteFill,
  Audio,
  Series,
  staticFile,
  delayRender,
  continueRender,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import {
  THEME_BACKGROUND_COLORS,
  THEME_COLORS,
  VISUAL_CONFIG,
  loadExcalidrawData,
} from "./utils/excalidrawUtils";
import { calculateSceneDurationFrames } from "./utils/animationDuration";
import { CaptionOverlay } from "./CaptionOverlay";
import type { SceneTtsDuration } from "./utils/captionUtils";
import { parseCaptionsFile } from "./utils/captionUtils";

type SceneConfig = {
  file: string;
  name: string;
};

type ExcalidrawSequenceProps = {
  scenes: SceneConfig[];
  theme?: "light" | "dark";
  captionsFile?: string;
  voiceoverFile?: string;
};

type SceneData = {
  svg: SVGSVGElement;
  finishedMs: number;
  durationInFrames: number;
};

const TRANSITION_DURATION_FRAMES = 15;
const DEFAULT_FPS = 30;
/** 最后一个场景动画结束后额外停留的帧数（2 秒） */
const LAST_SCENE_EXTRA_FRAMES = 60;

// 尝试从 captions-tts.json 加载 TTS 场景时长
const loadTtsSceneDurations = async (): Promise<SceneTtsDuration[] | null> => {
  try {
    const response = await fetch(staticFile("storyboard/captions-tts.json"));
    if (!response.ok) return null;
    const data = await response.json();
    const parsed = parseCaptionsFile(data);
    return parsed.sceneDurations;
  } catch {
    return null;
  }
};

/**
 * 加载字幕文件，优先使用 captions-tts.json，失败则回退到默认文件
 * 直接 GET 获取内容，避免额外的 HEAD 探测请求
 */
const loadCaptionsWithFallback = async (
  defaultFile: string
): Promise<{ file: string; data: unknown }> => {
  const ttsFile = "storyboard/captions-tts.json";

  // 如果传入的不是默认文件，直接使用
  if (defaultFile !== "storyboard/captions.json") {
    const response = await fetch(staticFile(defaultFile));
    const data = response.ok ? await response.json() : [];
    return { file: defaultFile, data };
  }

  // 先尝试 TTS 字幕文件
  try {
    const response = await fetch(staticFile(ttsFile));
    if (response.ok) {
      const data = await response.json();
      return { file: ttsFile, data };
    }
  } catch {
    // 回退到默认文件
  }

  // 回退到默认字幕文件
  try {
    const response = await fetch(staticFile(defaultFile));
    const data = response.ok ? await response.json() : [];
    return { file: defaultFile, data };
  } catch {
    return { file: defaultFile, data: [] };
  }
};

export const calculateSequenceMetadata = async ({
  props,
}: {
  props: ExcalidrawSequenceProps;
}): Promise<{ durationInFrames: number; fps: number }> => {
  const { scenes, theme = "light" } = props;
  const fps = DEFAULT_FPS;

  // 通过 loadExcalidrawData 获取精确的 finishedMs，再计算帧数
  const animationDurations = await Promise.all(
    scenes.map(async (scene) => {
      const { finishedMs } = await loadExcalidrawData(scene.file, theme);
      return calculateSceneDurationFrames(finishedMs, fps);
    })
  );

  // 尝试加载 TTS 时长并取 max(动画, TTS)
  const ttsSceneDurations = await loadTtsSceneDurations();
  const sceneDurations = animationDurations.map((animFrames, i) => {
    let frames = animFrames;
    if (ttsSceneDurations) {
      const ttsDuration = ttsSceneDurations[i];
      if (ttsDuration) {
        const ttsFrames = Math.ceil((ttsDuration.durationMs / 1000) * fps);
        frames = Math.max(frames, ttsFrames);
      }
    }
    // 最后一个场景额外停留
    if (i === scenes.length - 1) {
      frames += LAST_SCENE_EXTRA_FRAMES;
    }
    return frames;
  });

  // 计算总时长，扣除转场重叠帧
  const totalSceneFrames = sceneDurations.reduce((sum, d) => sum + d, 0);
  const overlapFrames = Math.max(0, scenes.length - 1) * TRANSITION_DURATION_FRAMES;
  const totalDurationInFrames = Math.max(1, totalSceneFrames - overlapFrames);

  return { durationInFrames: totalDurationInFrames, fps };
};

type SceneAnimationProps = {
  svg: SVGSVGElement;
  backgroundColor: string;
  durationInFrames: number;
  transitionDurationFrames?: number;
};

const SceneAnimation: React.FC<SceneAnimationProps> = ({
  svg,
  backgroundColor,
  durationInFrames,
  transitionDurationFrames = 15,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const fadeInOpacity = interpolate(frame, [0, transitionDurationFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const fadeOutStart = durationInFrames - transitionDurationFrames;
  const fadeOutOpacity = interpolate(frame, [fadeOutStart, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });

  const opacity = Math.min(fadeInOpacity, fadeOutOpacity);

  const scale = interpolate(frame, [0, transitionDurationFrames], [0.98, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  // 挂载 SVG 到容器（仅在 svg 变化时执行一次）
  useEffect(() => {
    if (svg && containerRef.current) {
      while (containerRef.current.firstChild) {
        containerRef.current.removeChild(containerRef.current.firstChild);
      }

      const clonedSvg = svg.cloneNode(true) as SVGSVGElement;
      // 确保 SVG 完整填充容器，保持宽高比
      clonedSvg.setAttribute("width", "100%");
      clonedSvg.setAttribute("height", "100%");
      clonedSvg.style.width = "100%";
      clonedSvg.style.height = "100%";
      clonedSvg.style.maxWidth = "100%";
      clonedSvg.style.maxHeight = "100%";
      if (!clonedSvg.getAttribute("preserveAspectRatio")) {
        clonedSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      }

      containerRef.current.appendChild(clonedSvg);
      svgRef.current = clonedSvg;
      clonedSvg.setCurrentTime(0);

      return () => {
        svgRef.current = null;
      };
    }
  }, [svg]);

  // 将 SVG 动画时间与当前帧同步
  useEffect(() => {
    if (svgRef.current) {
      const currentTimeMs = (frame / fps) * 1000;
      svgRef.current.setCurrentTime(currentTimeMs / 1000);
    }
  }, [frame, fps]);

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity,
          transform: `scale(${scale})`,
          overflow: "hidden",
        }}
      />
    </AbsoluteFill>
  );
};

export const ExcalidrawSequence: React.FC<ExcalidrawSequenceProps> = ({
  scenes,
  theme = "light",
  captionsFile = "storyboard/captions.json",
  voiceoverFile = "storyboard/voiceover.wav",
}) => {
  const [handle] = useState(() => delayRender("Loading Excalidraw scenes"));
  const [scenesData, setScenesData] = useState<SceneData[] | null>(null);
  const [resolvedCaptionsFile, setResolvedCaptionsFile] = useState<string>(captionsFile);
  const [error, setError] = useState<string | null>(null);
  const fps = DEFAULT_FPS;

  useEffect(() => {
    let mounted = true;

    const loadAllScenes = async () => {
      try {
        // 并行加载场景数据、字幕文件和 TTS 时长
        const [allSceneData, captionsResult, ttsSceneDurations] = await Promise.all([
          Promise.all(
            scenes.map(async (scene) => {
              const { svg, finishedMs } = await loadExcalidrawData(scene.file, theme);
              const durationInFrames = calculateSceneDurationFrames(finishedMs, fps);
              return { svg, finishedMs, durationInFrames } as SceneData;
            })
          ),
          loadCaptionsWithFallback(captionsFile),
          loadTtsSceneDurations(),
        ]);

        // 用 TTS 时长调整每个场景的帧数（取 max）
        if (ttsSceneDurations) {
          for (let i = 0; i < allSceneData.length; i++) {
            const ttsDuration = ttsSceneDurations[i];
            if (ttsDuration) {
              const ttsFrames = Math.ceil((ttsDuration.durationMs / 1000) * fps);
              allSceneData[i].durationInFrames = Math.max(
                allSceneData[i].durationInFrames,
                ttsFrames
              );
            }
          }
        }

        // 最后一个场景额外停留
        if (allSceneData.length > 0) {
          allSceneData[allSceneData.length - 1].durationInFrames += LAST_SCENE_EXTRA_FRAMES;
        }

        if (mounted) {
          setScenesData(allSceneData);
          setResolvedCaptionsFile(captionsResult.file);
          continueRender(handle);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Unknown error");
          continueRender(handle);
        }
      }
    };

    loadAllScenes();

    return () => {
      mounted = false;
    };
  }, [scenes, theme, handle, captionsFile, fps]);

  const backgroundColor = THEME_BACKGROUND_COLORS[theme];
  const textColor = THEME_COLORS[theme].text;

  if (error) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor,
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

  if (!scenesData) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor,
          color: textColor,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        Loading...
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor }}>
      <Series>
        {scenesData.map((sceneData, index) => (
          <Series.Sequence
            key={scenes[index].name}
            durationInFrames={sceneData.durationInFrames}
            offset={index === 0 ? 0 : -TRANSITION_DURATION_FRAMES}
          >
            <SceneAnimation
              svg={sceneData.svg}
              backgroundColor={backgroundColor}
              durationInFrames={sceneData.durationInFrames}
              transitionDurationFrames={TRANSITION_DURATION_FRAMES}
            />
          </Series.Sequence>
        ))}
      </Series>
      {resolvedCaptionsFile && (
        <CaptionOverlay captionsFile={resolvedCaptionsFile} fps={fps} />
      )}
      {voiceoverFile && <Audio src={staticFile(voiceoverFile)} />}
    </AbsoluteFill>
  );
};
