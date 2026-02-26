/**
 * 字幕工具函数模块
 * 提供 Caption 类型定义及核心纯函数
 */

/** 单条字幕数据结构 */
export type Caption = {
  text: string;    // 字幕文本内容
  startMs: number; // 字幕开始时间（毫秒）
  endMs: number;   // 字幕结束时间（毫秒）
  sceneIndex?: number; // 所属场景索引（0-based）
};

/** 每个场景的 TTS 时长信息 */
export type SceneTtsDuration = {
  sceneId: string;
  durationMs: number;
};

/** captions-tts.json 的完整格式 */
export type CaptionsTtsFile = {
  captions: Caption[];
  sceneDurations: SceneTtsDuration[];
  totalDurationMs: number;
};

/**
 * 验证一个未知值是否为合法的 Caption 对象
 * 要求：text 为非空字符串，startMs 和 endMs 为数值类型
 */
export function isValidCaption(item: unknown): item is Caption {
  if (typeof item !== "object" || item === null) return false;
  const obj = item as Record<string, unknown>;
  return (
    typeof obj.text === "string" &&
    obj.text.length > 0 &&
    typeof obj.startMs === "number" &&
    typeof obj.endMs === "number"
  );
}

/**
 * 解析字幕文件数据，兼容两种格式：
 * - 旧格式：Caption[] 数组
 * - 新格式：{ captions, sceneDurations, totalDurationMs } 对象
 */
export function parseCaptionsFile(data: unknown): {
  captions: Caption[];
  sceneDurations: SceneTtsDuration[] | null;
  totalDurationMs: number | null;
} {
  if (Array.isArray(data)) {
    // 旧格式：纯数组
    return {
      captions: data.filter(isValidCaption),
      sceneDurations: null,
      totalDurationMs: null,
    };
  }

  if (typeof data === "object" && data !== null && "captions" in data) {
    const file = data as CaptionsTtsFile;
    return {
      captions: (file.captions ?? []).filter(isValidCaption),
      sceneDurations: file.sceneDurations ?? null,
      totalDurationMs: file.totalDurationMs ?? null,
    };
  }

  return { captions: [], sceneDurations: null, totalDurationMs: null };
}

/**
 * 根据当前毫秒时间，从字幕数组中找出激活的字幕条目
 * 规则：startMs <= currentMs < endMs
 * 若有多条匹配，取 startMs 最大的一条；无匹配返回 null
 */
export function findActiveCaption(
  captions: Caption[],
  currentMs: number
): Caption | null {
  // 过滤出时间范围包含 currentMs 的条目
  const active = captions.filter(
    (c) => c.startMs <= currentMs && currentMs < c.endMs
  );

  if (active.length === 0) return null;

  // 多条重叠时取 startMs 最大的一条
  return active.reduce((prev, curr) =>
    curr.startMs > prev.startMs ? curr : prev
  );
}
