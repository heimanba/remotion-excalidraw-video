/**
 * 动画时长计算工具（Node.js 环境，含文件 I/O）
 * 供 generate-captions.ts 和 generate-voiceover.ts 共享使用
 */

import { readFile } from "fs/promises";
import { calculateSceneDurationFrames, ANIMATION_BUFFER_MS } from "../src/utils/animationDuration";

// 重新导出浏览器侧的纯计算函数，保持接口统一
export { calculateSceneDurationFrames, ANIMATION_BUFFER_MS };

// ── 与 excalidraw-animate 的 animateSvg 保持一致的常量 ──
/** 一个分组的总动画时长预算（毫秒） */
export const ANIMATE_GROUP_DUR = 5000;
/** 独立元素的默认动画时长（毫秒） */
export const ANIMATE_INDIVIDUAL_DUR = 500;
/** animateSvg 在 finishedMs 计算时追加的尾部 margin（毫秒） */
export const ANIMATE_MARGIN_MS = 1000;

/** Excalidraw 元素的最小类型定义（供脚本侧使用） */
export type ExcalidrawElementLike = {
  id: string;
  isDeleted?: boolean;
  groupIds?: string[];
  customData?: {
    animate?: {
      order?: number;
      duration?: number;
    };
  };
};

/**
 * 计算 animateSvg 的 finishedMs（不含 ANIMATION_BUFFER_MS）
 *
 * 与 excalidraw-animate 的 animateSvg 内部逻辑保持一致：
 * - 元素按 customData.animate.order 排序
 * - 分组元素：每个成员耗时 ANIMATE_GROUP_DUR / (group.length + 1)
 * - 独立元素：耗时 ANIMATE_INDIVIDUAL_DUR
 * - 返回值 = current + ANIMATE_MARGIN_MS
 *
 * @param elements - 非已删除的 Excalidraw 元素数组
 * @returns finishedMs（毫秒），若数组为空返回 0
 */
export function getExcalidrawFinishedMs(
  elements: ExcalidrawElementLike[]
): number {
  if (elements.length === 0) return 0;

  // 按 customData.animate.order 排序（与 ExcalidrawSequence 的 sortElementsByAnimateOrder 一致）
  const sorted = [...elements].sort((a, b) => {
    const aOrder = a.customData?.animate?.order ?? 0;
    const bOrder = b.customData?.animate?.order ?? 0;
    return aOrder - bOrder;
  });

  // 构建 groupId → 成员列表（与 animateSvg 的 createGroups 一致）
  const groups: Record<string, ExcalidrawElementLike[]> = {};
  for (const el of elements) {
    const gid = el.groupIds?.[0];
    if (gid) {
      groups[gid] = groups[gid] || [];
      groups[gid].push(el);
    }
  }

  // 模拟 animateSvg 的 current 累加
  let current = 0;
  const finished = new Set<string>();
  const processedGroups = new Set<string>();

  for (const el of sorted) {
    if (finished.has(el.id)) continue;

    const gid = el.groupIds?.[0];
    if (gid && !processedGroups.has(gid)) {
      const group = groups[gid] || [];
      const dur = ANIMATE_GROUP_DUR / (group.length + 1);

      current += dur;
      finished.add(el.id);

      for (const member of group) {
        if (!finished.has(member.id)) {
          current += dur;
          finished.add(member.id);
        }
      }
      processedGroups.add(gid);
    } else if (!gid) {
      // 独立元素
      current += ANIMATE_INDIVIDUAL_DUR;
      finished.add(el.id);
    }
  }

  // animateSvg 内部：finishedMs = current + ANIMATE_MARGIN_MS
  return current + ANIMATE_MARGIN_MS;
}

/**
 * 从文件路径读取 excalidraw 文件并计算动画时长（含 ANIMATION_BUFFER_MS）
 *
 * @param filePath - excalidraw 文件的绝对路径
 * @returns 动画总时长（毫秒），失败时返回 ANIMATION_BUFFER_MS
 */
export async function getExcalidrawAnimationMsFromFile(
  filePath: string
): Promise<number> {
  try {
    const content = await readFile(filePath, "utf-8");
    const data = JSON.parse(content);
    const elements: ExcalidrawElementLike[] = (data.elements ?? []).filter(
      (el: ExcalidrawElementLike) => !el.isDeleted
    );

    const finishedMs = getExcalidrawFinishedMs(elements);
    return finishedMs + ANIMATION_BUFFER_MS;
  } catch {
    return ANIMATION_BUFFER_MS;
  }
}
