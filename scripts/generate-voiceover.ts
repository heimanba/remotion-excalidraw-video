#!/usr/bin/env npx ts-node

/**
 * TTS 语音合成脚本
 * 读取 public/storyboard/captions.json 中的字幕，
 * 调用阿里云百炼 Qwen3-TTS API 生成配音，
 * 输出合并后的音频文件和调整后的字幕时间轴。
 *
 * 使用方法：
 *   npx ts-node --project scripts/tsconfig.json scripts/generate-voiceover.ts
 *   npx ts-node --project scripts/tsconfig.json scripts/generate-voiceover.ts --voice Luna
 *
 * 环境变量：
 *   DASHSCOPE_API_KEY - 阿里云百炼 API Key
 */

import { execSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import path from "path";
import { getExcalidrawAnimationMsFromFile } from "./animationDuration";

// ==================== 配置 ====================

// 尝试加载 .env 文件
const envPath = path.resolve(process.cwd(), ".env");
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, "utf-8");
  envContent.split("\n").forEach((line) => {
    const [key, ...valueParts] = line.split("=");
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join("=").trim();
    }
  });
}

const API_KEY = process.env.DASHSCOPE_API_KEY;
const TTS_API_URL =
  "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";

// Qwen3-TTS 音色选项
const VOICE_OPTIONS: Record<string, string> = {
  // 中文音色
  Cherry: "Cherry（甜美女声）",
  Serena: "Serena（温柔女声）",
  Diana: "Diana（知性女声）",
  Luna: "Luna（活力女声）",
  Ethan: "Ethan（沉稳男声）",
  Marcus: "Marcus（磁性男声）",
  Alexander: "Alexander（大气男声）",
  Cedric: "Cedric（亲切男声）",
};

// 默认配置
const DEFAULT_CONFIG = {
  model: "qwen3-tts-instruct-flash",
  voice: "Ethan",
  languageType: "Auto",
  instructions: `吐字清晰精准，字正腔圆，语速适中。
遇到英文产品名或品牌名时，请逐字母清晰拼读，例如：MCP 读作 M-C-P。
遇到中文品牌名或专业术语时（如：通义千问, Code），请放慢语速，重读强调，确保每个字清晰可辨。
在逗号处请保持适当停顿，确保语义清晰。`,
};

// 音频输出配置
const OUTPUT_SAMPLE_RATE = 24000;
const OUTPUT_CHANNELS = 1;

// 字幕间隙配置
const MIN_GAP_MS = 100;
const SCENE_GAP_MS = 500; // 场景间过渡间隙

// ==================== 类型定义 ====================

interface CaptionEntry {
  text: string;
  startMs: number;
  endMs: number;
  sceneIndex?: number;
}

interface ProcessedSegment {
  audioPath: string;
  text: string;
  sceneIndex: number;
  originalStartMs: number;
  originalEndMs: number;
  actualDurationMs: number;
  newStartMs?: number;
  newEndMs?: number;
}

interface SceneTtsDuration {
  sceneId: string;
  durationMs: number;
}

interface CaptionsTtsOutput {
  captions: CaptionEntry[];
  sceneDurations: SceneTtsDuration[];
  totalDurationMs: number;
}

// ==================== TTS API ====================

async function synthesizeSpeech(
  text: string,
  options: {
    model?: string;
    voice?: string;
    languageType?: string;
    instructions?: string;
  } = {}
): Promise<Buffer> {
  const {
    model = DEFAULT_CONFIG.model,
    voice = DEFAULT_CONFIG.voice,
    languageType = DEFAULT_CONFIG.languageType,
    instructions = DEFAULT_CONFIG.instructions,
  } = options;

  if (!API_KEY) {
    throw new Error("未找到 DASHSCOPE_API_KEY，请在 .env 文件中配置");
  }

  // 构建请求体
  const requestBody: Record<string, unknown> = {
    model,
    input: {
      text,
      voice,
      language_type: languageType,
    },
  };

  // 如果使用 instruct 模型，添加指令控制
  if (instructions && model.includes("instruct")) {
    (requestBody.input as Record<string, unknown>).instructions = instructions;
    requestBody.parameters = { optimize_instructions: true };
  }

  const response = await fetch(TTS_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`TTS API 调用失败: ${response.status} - ${error}`);
  }

  const result = (await response.json()) as {
    code?: string;
    message?: string;
    output?: { audio?: { url?: string } };
  };

  // 检查错误
  if (result.code) {
    throw new Error(`TTS API 错误: ${result.code} - ${result.message}`);
  }

  // 获取音频 URL
  const audioUrl = result.output?.audio?.url;
  if (!audioUrl) {
    throw new Error(`未返回音频 URL: ${JSON.stringify(result)}`);
  }

  // 下载音频数据
  console.log(`  音频 URL: ${audioUrl}`);
  const audioResponse = await fetch(audioUrl);
  if (!audioResponse.ok) {
    throw new Error(`下载音频失败: ${audioResponse.status}`);
  }

  return Buffer.from(await audioResponse.arrayBuffer());
}

// ==================== 音频处理 ====================

function getAudioDuration(audioPath: string): number {
  try {
    const output = execSync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioPath}"`,
      { encoding: "utf-8" }
    );
    return parseFloat(output.trim());
  } catch (error) {
    console.error("获取音频时长失败:", (error as Error).message);
    return 0;
  }
}

function normalizeAudio(inputPath: string, outputPath: string): void {
  execSync(
    `ffmpeg -i "${inputPath}" -ar ${OUTPUT_SAMPLE_RATE} -ac ${OUTPUT_CHANNELS} -y "${outputPath}" -v quiet`,
    { stdio: "inherit" }
  );
}

function mergeAudioSegments(
  segments: ProcessedSegment[],
  outputPath: string,
  totalDurationMs: number // 最终音频的总时长（包含场景间静音填充）
): void {
  const tempDir = path.join(process.cwd(), "temp", "tts_merge");
  if (existsSync(tempDir)) {
    rmSync(tempDir, { recursive: true });
  }
  mkdirSync(tempDir, { recursive: true });

  // 为每个片段生成静音填充和音频文件
  const fileList: string[] = [];
  let currentTime = 0;

  segments.forEach((segment, index) => {
    const startMs = segment.newStartMs!;

    // 如果有间隙，添加静音
    if (startMs > currentTime) {
      const silenceDuration = (startMs - currentTime) / 1000;
      const silencePath = path.join(tempDir, `silence_${index}.wav`);
      execSync(
        `ffmpeg -f lavfi -i anullsrc=r=${OUTPUT_SAMPLE_RATE}:cl=mono -t ${silenceDuration} -y "${silencePath}" -v quiet`,
        { stdio: "inherit" }
      );
      fileList.push(`file '${silencePath}'`);
      currentTime = startMs;
    }

    // 添加音频片段
    fileList.push(`file '${segment.audioPath}'`);
    currentTime = segment.newEndMs!;
  });

  // 如果最后还有尾部静音（场景动画比 TTS 长），添加尾部静音
  if (totalDurationMs > currentTime) {
    const tailSilenceDuration = (totalDurationMs - currentTime) / 1000;
    const tailSilencePath = path.join(tempDir, "silence_tail.wav");
    execSync(
      `ffmpeg -f lavfi -i anullsrc=r=${OUTPUT_SAMPLE_RATE}:cl=mono -t ${tailSilenceDuration} -y "${tailSilencePath}" -v quiet`,
      { stdio: "inherit" }
    );
    fileList.push(`file '${tailSilencePath}'`);
    console.log(`  添加尾部静音: ${tailSilenceDuration.toFixed(2)}s`);
  }

  // 写入文件列表
  const listPath = path.join(tempDir, "files.txt");
  writeFileSync(listPath, fileList.join("\n"));

  // 合并所有音频
  execSync(
    `ffmpeg -f concat -safe 0 -i "${listPath}" -ar ${OUTPUT_SAMPLE_RATE} -ac ${OUTPUT_CHANNELS} -y "${outputPath}" -v quiet`,
    { stdio: "inherit" }
  );

  // 清理临时文件
  rmSync(tempDir, { recursive: true });
}

// ==================== 主逻辑 ====================

async function processSubtitle(
  subtitle: CaptionEntry,
  index: number,
  tempDir: string,
  voice: string
): Promise<ProcessedSegment | null> {
  const { text, startMs, endMs, sceneIndex } = subtitle;
  const originalDuration = (endMs - startMs) / 1000;

  console.log(`\n[${index + 1}] (场景${sceneIndex ?? "?"}) "${text}"`);
  console.log(
    `  原始时间轴: ${(startMs / 1000).toFixed(2)}s - ${(endMs / 1000).toFixed(2)}s (${originalDuration.toFixed(2)}s)`
  );

  const options = {
    voice,
    model: DEFAULT_CONFIG.model,
    languageType: DEFAULT_CONFIG.languageType,
    instructions: DEFAULT_CONFIG.instructions,
  };

  // 生成原始音频
  const rawPath = path.join(tempDir, `raw_${index}.wav`);
  console.log(`  正在合成语音...`);

  try {
    const audioBuffer = await synthesizeSpeech(text, options);
    writeFileSync(rawPath, audioBuffer);
  } catch (error) {
    console.error(`  TTS 失败: ${(error as Error).message}`);
    return null;
  }

  // 获取实际时长
  const actualDuration = getAudioDuration(rawPath);
  console.log(`  实际时长: ${actualDuration.toFixed(2)}s`);

  // 统一音频格式
  const normalizedPath = path.join(tempDir, `normalized_${index}.wav`);
  normalizeAudio(rawPath, normalizedPath);

  return {
    audioPath: normalizedPath,
    text,
    sceneIndex: sceneIndex ?? 0,
    originalStartMs: startMs,
    originalEndMs: endMs,
    actualDurationMs: Math.round(actualDuration * 1000),
  };
}

function rebuildTimeline(
  segments: ProcessedSegment[],
  originalSubtitles: CaptionEntry[],
  sceneIds: string[],
  sceneAnimationDurations: number[] // 每个场景的动画时长（ms）
): CaptionsTtsOutput {
  const newCaptions: CaptionEntry[] = [];
  const sceneDurations: SceneTtsDuration[] = [];
  let currentTime = 0;

  // 按 sceneIndex 分组
  const sceneGroups = new Map<number, { segments: ProcessedSegment[]; originals: CaptionEntry[] }>();
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const orig = originalSubtitles[i];
    const si = seg.sceneIndex;
    if (!sceneGroups.has(si)) {
      sceneGroups.set(si, { segments: [], originals: [] });
    }
    sceneGroups.get(si)!.segments.push(seg);
    sceneGroups.get(si)!.originals.push(orig);
  }

  // 按 sceneIndex 顺序处理
  const sortedSceneIndices = [...sceneGroups.keys()].sort((a, b) => a - b);

  for (const sceneIdx of sortedSceneIndices) {
    const { segments: sceneSegments, originals: sceneOriginals } = sceneGroups.get(sceneIdx)!;
    const sceneStartTime = currentTime;

    for (let i = 0; i < sceneSegments.length; i++) {
      const segment = sceneSegments[i];

      // 计算字幕间隙
      let gap: number;
      if (i === 0 && sceneIdx === sortedSceneIndices[0]) {
        // 第一个场景的第一条字幕：保留原始起始间隙
        gap = Math.max(0, sceneOriginals[0].startMs);
      } else if (i === 0) {
        // 新场景的第一条字幕：使用场景间过渡间隙
        gap = SCENE_GAP_MS;
      } else {
        // 同场景内的后续字幕：使用原始间隙或默认间隙
        const prevOrig = sceneOriginals[i - 1];
        const currOrig = sceneOriginals[i];
        const originalGap = currOrig.startMs - prevOrig.endMs;
        gap = Math.max(MIN_GAP_MS, Math.min(originalGap, 1000));
      }

      const startMs = currentTime + gap;
      const endMs = startMs + segment.actualDurationMs;

      newCaptions.push({
        text: segment.text,
        startMs,
        endMs,
        sceneIndex: sceneIdx,
      });

      segment.newStartMs = startMs;
      segment.newEndMs = endMs;
      currentTime = endMs;
    }

    // 计算该场景的 TTS 时长
    const ttsDurationMs = currentTime - sceneStartTime;
    
    // 获取该场景的动画时长
    const animationDurationMs = sceneAnimationDurations[sceneIdx] ?? 0;
    
    // 如果动画时长 > TTS 时长，需要添加静音填充
    // 使用 max(TTS, 动画) 作为该场景的实际时长
    const actualSceneDurationMs = Math.max(ttsDurationMs, animationDurationMs);
    
    // 更新 currentTime 到场景实际结束时间（用于下一场景的起始计算）
    currentTime = sceneStartTime + actualSceneDurationMs;

    const sceneId = sceneIds[sceneIdx] ?? String(sceneIdx).padStart(2, "0");
    sceneDurations.push({
      sceneId,
      durationMs: actualSceneDurationMs,
    });

    // 输出对比信息
    const paddingMs = actualSceneDurationMs - ttsDurationMs;
    if (paddingMs > 0) {
      console.log(
        `  场景 ${sceneId}: TTS ${(ttsDurationMs / 1000).toFixed(2)}s, ` +
          `动画 ${(animationDurationMs / 1000).toFixed(2)}s, ` +
          `添加静音填充 ${(paddingMs / 1000).toFixed(2)}s`
      );
    } else {
      console.log(
        `  场景 ${sceneId}: TTS ${(ttsDurationMs / 1000).toFixed(2)}s ` +
          `(${sceneSegments.length} 条字幕)`
      );
    }
  }

  const totalDurationMs = currentTime;

  return {
    captions: newCaptions,
    sceneDurations,
    totalDurationMs,
  };
}

async function main(): Promise<void> {
  console.log("=".repeat(60));
  console.log("阿里云百炼 Qwen3-TTS 语音合成");
  console.log("=".repeat(60));

  // 解析命令行参数
  const args = process.argv.slice(2);
  let voice = DEFAULT_CONFIG.voice;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--voice" && args[i + 1]) {
      voice = args[i + 1];
    }
  }

  // 文件路径
  const cwd = process.cwd();
  const inputFile = path.resolve(cwd, "public/storyboard/captions.json");
  const outputAudio = path.resolve(cwd, "public/storyboard/voiceover.wav");
  const outputSubtitle = path.resolve(cwd, "public/storyboard/captions-tts.json");

  console.log(`\n输入文件: ${inputFile}`);
  console.log(`输出音频: ${outputAudio}`);
  console.log(`输出字幕: ${outputSubtitle}`);
  console.log(`音色: ${voice} (${VOICE_OPTIONS[voice] || "未知"})`);

  // 读取字幕文件
  if (!existsSync(inputFile)) {
    console.error(`错误: 找不到输入文件 ${inputFile}`);
    process.exit(1);
  }

  const subtitles: CaptionEntry[] = JSON.parse(readFileSync(inputFile, "utf-8"));
  console.log(`\n共有 ${subtitles.length} 条字幕`);

  // 从字幕中提取场景 ID 列表（按 sceneIndex 顺序）
  const sceneIndexSet = new Set<number>();
  for (const sub of subtitles) {
    sceneIndexSet.add(sub.sceneIndex ?? 0);
  }
  const sceneIds = [...sceneIndexSet]
    .sort((a, b) => a - b)
    .map((idx) => String(idx + 1).padStart(2, "0"));

  // 读取每个场景的动画时长
  const assetsDir = path.resolve(cwd, "public/storyboard/assets");
  const sceneAnimationDurations: number[] = [];
  console.log("\n--- 阶段0: 计算动画时长 ---");
  for (const sceneId of sceneIds) {
    const excalidrawPath = path.join(assetsDir, `${sceneId}.excalidraw`);
    const animationMs = await getExcalidrawAnimationMsFromFile(excalidrawPath);
    sceneAnimationDurations.push(animationMs);
    console.log(`  场景 ${sceneId}: 动画时长 ${(animationMs / 1000).toFixed(2)}s`);
  }

  // 创建临时目录
  const tempDir = path.join(cwd, "temp", "tts_cache");
  if (existsSync(tempDir)) {
    rmSync(tempDir, { recursive: true });
  }
  mkdirSync(tempDir, { recursive: true });

  // 处理每条字幕
  console.log("\n--- 阶段1: 生成语音 ---");
  const segments: ProcessedSegment[] = [];
  for (let i = 0; i < subtitles.length; i++) {
    const segment = await processSubtitle(subtitles[i], i, tempDir, voice);
    if (segment) {
      segments.push(segment);
    }
  }

  if (segments.length === 0) {
    console.error("错误: 没有成功生成任何语音片段");
    process.exit(1);
  }

  // 重建时间轴（场景感知，考虑动画时长填充）
  console.log("\n--- 阶段2: 重建时间轴 ---");
  const ttsOutput = rebuildTimeline(segments, subtitles, sceneIds, sceneAnimationDurations);

  // 输出时间轴对比
  console.log("\n时间轴调整对比:");
  const originalTotal = Math.max(...subtitles.map((s) => s.endMs));
  console.log(`  原始总时长: ${(originalTotal / 1000).toFixed(2)}s`);
  console.log(`  新总时长: ${(ttsOutput.totalDurationMs / 1000).toFixed(2)}s`);
  console.log(`  时长变化: ${((ttsOutput.totalDurationMs - originalTotal) / 1000).toFixed(2)}s`);

  // 保存新的字幕文件（新格式：包含 captions + sceneDurations + totalDurationMs）
  writeFileSync(outputSubtitle, JSON.stringify(ttsOutput, null, 2));
  console.log(`\n字幕文件已保存: ${outputSubtitle}`);

  // 合并所有音频片段（包含场景间静音填充）
  console.log("\n--- 阶段3: 合并音频 ---");
  mergeAudioSegments(segments, outputAudio, ttsOutput.totalDurationMs);

  // 清理临时文件
  rmSync(tempDir, { recursive: true });

  console.log("\n" + "=".repeat(60));
  console.log("完成！");
  console.log(`  音频: ${outputAudio}`);
  console.log(`  字幕: ${outputSubtitle}`);
  console.log("=".repeat(60));

}

main().catch((error) => {
  console.error("\n错误:", error.message);
  process.exit(1);
});
