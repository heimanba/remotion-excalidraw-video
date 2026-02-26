#!/usr/bin/env npx ts-node

/**
 * 字幕生成脚本
 * 读取 public/storyboard/scenes/*.md 中的 narration 字段，
 * 结合 public/storyboard/assets/*.excalidraw 的动画时长，
 * 生成整体字幕 JSON 文件。
 */

import { promises as fs } from "fs";
import path from "path";
import matter from "gray-matter";
import {
  getExcalidrawAnimationMsFromFile,
  calculateSceneDurationFrames,
  ANIMATION_BUFFER_MS,
} from "./animationDuration";

interface CaptionEntry {
  text: string;
  startMs: number;
  endMs: number;
  sceneIndex: number;
}

interface SceneFrontmatter {
  scene_id: string;
  index: number;
  duration: number; // 秒
  narration: string;
}

// ── 与 ExcalidrawSequence.tsx 保持一致的常量 ──
const FPS = 30;
const TRANSITION_DURATION_FRAMES = 15; // Series.Sequence 的转场重叠帧数

/**
 * 将 narration 文本按行拆分，过滤空行
 */
function splitNarration(narration: string): string[] {
  return narration
    .split("\n")
    .map((line) => line.trim().replace(/[，。]$/, ""))
    .filter((line) => line.length > 0);
}

/**
 * 将旁白行均匀分配到指定时长内，返回字幕条目
 */
function buildCaptions(
  lines: string[],
  startMs: number,
  totalMs: number,
  sceneIndex: number
): CaptionEntry[] {
  if (lines.length === 0) return [];

  const perLineMs = Math.floor(totalMs / lines.length);
  return lines.map((text, i) => ({
    text,
    startMs: startMs + i * perLineMs,
    endMs: startMs + (i + 1) * perLineMs,
    sceneIndex,
  }));
}

async function generateCaptions(): Promise<void> {
  const cwd = process.cwd();
  const scenesDir = path.resolve(cwd, "public/storyboard/scenes");
  const assetsDir = path.resolve(cwd, "public/storyboard/assets");
  const outputFile = path.resolve(cwd, "public/storyboard/captions.json");

  // 读取所有场景 md 文件
  const entries = await fs.readdir(scenesDir, { withFileTypes: true });
  const mdFiles = entries
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));

  if (mdFiles.length === 0) {
    console.warn("Warning: No scene .md files found in", scenesDir);
    await fs.writeFile(outputFile, "[]", "utf-8");
    return;
  }

  // ── Pass 1: 收集每个分镜的原始数据 ──
  type SceneInfo = {
    sceneId: string;
    narration: string;
    // animateSvg 的 finishedMs（不含 ANIMATION_BUFFER_MS）
    finishedMs: number;
    source: "excalidraw" | "frontmatter";
  };
  const sceneInfos: SceneInfo[] = [];

  for (const mdFile of mdFiles) {
    const mdPath = path.resolve(scenesDir, mdFile);
    const content = await fs.readFile(mdPath, "utf-8");
    const { data } = matter(content);
    const frontmatter = data as Partial<SceneFrontmatter>;

    const narration = frontmatter.narration ?? "";
    const durationSec = frontmatter.duration ?? 0;

    const sceneId = path.basename(mdFile, ".md");
    const excalidrawPath = path.resolve(assetsDir, `${sceneId}.excalidraw`);

    // getExcalidrawAnimationMsFromFile 返回 finishedMs + ANIMATION_BUFFER_MS
    // 这里需要 finishedMs（不含 buffer），所以减去 ANIMATION_BUFFER_MS
    const animationMs = await getExcalidrawAnimationMsFromFile(excalidrawPath);
    const hasExcalidraw = animationMs > ANIMATION_BUFFER_MS;
    const finishedMs = hasExcalidraw
      ? animationMs - ANIMATION_BUFFER_MS
      : durationSec * 1000;

    sceneInfos.push({
      sceneId,
      narration,
      finishedMs,
      source: hasExcalidraw ? "excalidraw" : "frontmatter",
    });
  }

  // ── Pass 2: 按照 ExcalidrawSequence.tsx 的逻辑计算帧数和绝对时间 ──
  const sceneDurationFrames = sceneInfos.map((info) =>
    calculateSceneDurationFrames(info.finishedMs, FPS)
  );

  // 计算每个分镜在合成中的绝对起始帧
  const sceneStartFrames: number[] = [];
  for (let i = 0; i < sceneDurationFrames.length; i++) {
    if (i === 0) {
      sceneStartFrames.push(0);
    } else {
      const prevStart = sceneStartFrames[i - 1];
      const prevDuration = sceneDurationFrames[i - 1];
      sceneStartFrames.push(prevStart + prevDuration - TRANSITION_DURATION_FRAMES);
    }
  }

  // ── Pass 3: 生成字幕，使用绝对帧时间 ──
  const allCaptions: CaptionEntry[] = [];

  for (let i = 0; i < sceneInfos.length; i++) {
    const info = sceneInfos[i];
    const startFrame = sceneStartFrames[i];
    const durationFrames = sceneDurationFrames[i];

    // 帧转毫秒（与 CaptionOverlay 中 frame * (1000 / fps) 一致）
    const startMs = Math.round((startFrame * 1000) / FPS);
    const sceneDurationMs = Math.round((durationFrames * 1000) / FPS);

    const lines = splitNarration(info.narration);
    const captions = buildCaptions(lines, startMs, sceneDurationMs, i);
    allCaptions.push(...captions);

    console.log(
      `✓ 分镜 ${info.sceneId}: ${lines.length} 条字幕，` +
        `finishedMs=${Math.round(info.finishedMs)} + buffer=${ANIMATION_BUFFER_MS} → ${durationFrames} 帧，` +
        `绝对起始 ${startMs}ms (来自 ${info.source})`
    );
  }

  await fs.writeFile(outputFile, JSON.stringify(allCaptions, null, 2), "utf-8");
  console.log(`✓ 字幕已生成：${outputFile}（共 ${allCaptions.length} 条）`);
}

generateCaptions().catch((err) => {
  console.error("字幕生成失败:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
