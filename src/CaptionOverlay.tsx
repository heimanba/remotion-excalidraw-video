import { useEffect, useState } from "react";
import { AbsoluteFill, staticFile, useCurrentFrame } from "remotion";
import { findActiveCaption, parseCaptionsFile, type Caption } from "./utils/captionUtils";

/** CaptionOverlay 组件的 Props 类型 */
type CaptionOverlayProps = {
  captionsFile: string; // 字幕文件路径（staticFile 路径）
  fps: number;          // 视频帧率，用于帧号转毫秒
};

/**
 * 字幕叠加层组件
 * 根据当前帧时间，从字幕文件中加载并显示对应字幕
 * 样式为 TikTok 风格：白色文字、黑色描边、底部居中、半透明背景
 */
export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({ captionsFile, fps }) => {
  const [captions, setCaptions] = useState<Caption[]>([]);
  const frame = useCurrentFrame();
  // 将帧号转换为毫秒时间
  const currentMs = frame * (1000 / fps);

  useEffect(() => {
    fetch(staticFile(captionsFile))
      .then((res) => res.json())
      .then((data) => {
        const parsed = parseCaptionsFile(data);
        setCaptions(parsed.captions);
      })
      .catch((err) => {
        console.error("Failed to load captions:", err);
      });
  }, [captionsFile]);

  // 获取当前时间对应的激活字幕
  const activeCaption = findActiveCaption(captions, currentMs);

  // 无激活字幕时不渲染任何内容
  if (!activeCaption) return null;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: 60,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          color: "#FFFFFF",
          fontSize: 40,
          fontWeight: "bold",
          textAlign: "center",
          backgroundColor: "rgba(0,0,0,0.5)",
          padding: "8px 20px",
          borderRadius: 8,
          maxWidth: "90%",
          wordBreak: "break-word",
          // 四方向黑色描边，确保在浅色背景上的可读性
          textShadow:
            "2px 2px 4px black, -2px -2px 4px black, 2px -2px 4px black, -2px 2px 4px black",
        }}
      >
        {activeCaption.text}
      </div>
    </AbsoluteFill>
  );
};
