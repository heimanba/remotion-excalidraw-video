/**
 * 动画时长计算工具（浏览器环境纯计算函数）
 * 不含文件 I/O，可在浏览器和 Node.js 环境中使用
 */

/** ExcalidrawSequence 在 loadSceneData 中额外添加的缓冲时长（毫秒） */
export const ANIMATION_BUFFER_MS = 1000;

/**
 * 将 animateSvg 返回的 finishedMs 转换为帧数
 *
 * @param finishedMs - animateSvg 返回的动画完成时间戳（毫秒）
 * @param fps - 视频帧率
 * @param animationBufferMs - 额外缓冲时长，默认 ANIMATION_BUFFER_MS
 * @returns 向上取整的帧数，最小为 1
 */
export function calculateSceneDurationFrames(
  finishedMs: number,
  fps: number,
  animationBufferMs: number = ANIMATION_BUFFER_MS
): number {
  const totalMs = finishedMs + animationBufferMs;
  return Math.max(1, Math.ceil((totalMs / 1000) * fps));
}
