# Excalidraw Video — 使用文档

基于 [Remotion](https://www.remotion.dev/) 构建的自动化视频生成工具，将 Excalidraw 绘图动画序列渲染为高质量视频，支持字幕叠加和 AI 语音合成配音。

---

## 目录

1. [项目概览](#项目概览)
2. [快速开始](#快速开始)
3. [项目结构](#项目结构)
4. [工作流程](#工作流程)
5. [分镜管理](#分镜管理)
6. [视觉规范配置](#视觉规范配置)
7. [字幕与配音](#字幕与配音)
8. [渲染视频](#渲染视频)
9. [常用命令](#常用命令)

---

## 项目概览

本项目的核心流程：

```
Excalidraw 绘图文件 (.excalidraw)
        ↓
  场景配置自动生成
        ↓
  字幕文件生成 (captions.json)
        ↓
  AI 语音合成 (voiceover.wav + captions-tts.json)  ← 可选
        ↓
  Remotion 预览 / 渲染输出 (MP4)
```

---

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量（可选，语音合成需要）

复制 `.env.example` 为 `.env`，填入阿里云百炼 API Key：

```bash
cp .env.example .env
```

```env
DASHSCOPE_API_KEY=your_api_key_here
```

> API Key 获取方式：https://help.aliyun.com/zh/model-studio/developer-reference/get-api-key

### 3. 准备分镜素材

将 Excalidraw 文件放入 `public/storyboard/assets/`，按数字命名：

```
public/storyboard/assets/
  01.excalidraw
  02.excalidraw
  ...
```

同时在 `public/storyboard/scenes/` 创建对应的场景描述文件（见[分镜管理](#分镜管理)）。

### 4. 生成配置与字幕

```bash
npm run generate
```

### 5. 启动预览

```bash
npm run dev
```

浏览器打开 Remotion Studio，即可实时预览视频效果。

### 6. 渲染输出

```bash
npx remotion render
```

---

## 项目结构

```
.
├── public/
│   └── storyboard/
│       ├── assets/          # Excalidraw 绘图文件（01.excalidraw, 02.excalidraw...）
│       ├── scenes/          # 分镜描述文件（01.md, 02.md...）
│       ├── index.md         # 分镜大纲（元信息）
│       ├── visual-spec.md   # 全局视觉规范配置
│       ├── captions.json    # 生成的字幕文件（基于动画时长）
│       ├── captions-tts.json # 生成的 TTS 字幕文件（基于实际语音时长）
│       └── voiceover.wav    # 生成的配音文件
│
├── src/
│   ├── config/
│   │   ├── storyboardScenes.ts  # 自动生成的场景列表（勿手动编辑）
│   │   └── visualConfig.ts      # 自动生成的视觉配置（勿手动编辑）
│   ├── utils/
│   │   ├── excalidrawUtils.ts   # Excalidraw 数据加载与渲染工具
│   │   ├── animationDuration.ts # 动画时长计算工具
│   │   └── captionUtils.ts      # 字幕解析工具
│   ├── ExcalidrawSequence.tsx   # 核心序列组件（场景编排、转场、字幕）
│   ├── ExcalidrawAnimation.tsx  # 单场景动画组件
│   ├── CaptionOverlay.tsx       # 字幕叠加组件
│   └── Root.tsx                 # Remotion 入口，注册 Composition
│
├── scripts/
│   ├── generate-storyboard-config.ts  # 扫描 assets 目录，生成场景配置
│   ├── generate-captions.ts           # 读取场景 narration，生成字幕 JSON
│   ├── generate-voiceover.ts          # 调用 TTS API，生成配音和 TTS 字幕
│   ├── animationDuration.ts           # 动画时长计算（脚本侧）
│   └── defaultVisualConfig.ts         # 视觉配置默认值
│
├── .env                  # 环境变量（本地，不提交 git）
├── .env.example          # 环境变量模板
├── remotion.config.ts    # Remotion 配置
└── package.json
```

---

## 工作流程

### 完整流程（含配音）

```bash
# 步骤 1：生成场景配置 + 字幕（并行执行）
npm run generate:storyboard   # 扫描 assets，生成 storyboardScenes.ts 和 visualConfig.ts
npm run generate:captions     # 读取 scenes/*.md 的 narration，生成 captions.json

# 步骤 2：生成 AI 配音（需要 DASHSCOPE_API_KEY）
npm run generate:voiceover    # 调用 Qwen3-TTS，生成 voiceover.wav 和 captions-tts.json

# 或者一键执行以上所有步骤
npm run generate
```

### 仅预览（不需要配音）

```bash
npm run generate:storyboard
npm run generate:captions
npm run dev
```

---

## 分镜管理

### 添加新分镜

1. 在 `public/storyboard/assets/` 放入 Excalidraw 文件，按数字顺序命名：

   ```
   07.excalidraw
   ```

2. 在 `public/storyboard/scenes/` 创建对应的场景描述文件 `07.md`：

   ```markdown
   ---
   scene_id: scene-07
   index: 7
   type: feature
   title: 场景标题
   duration: 20
   narration: |
     这里是旁白文字，每行会生成一条字幕。
     支持多行，按换行符分割。
   ---

   # 分镜 07: 场景标题

   ## 画面内容
   ...
   ```

3. 重新运行生成命令：

   ```bash
   npm run generate
   ```

场景文件会按文件名自然排序（01, 02, 10, 20 而非字典序）。

### 场景描述文件 Front Matter 字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `scene_id` | string | 场景唯一标识 |
| `index` | number | 场景序号 |
| `type` | string | 场景类型（opening / overview / demo / feature / closing 等） |
| `title` | string | 场景标题 |
| `duration` | number | 预估时长（秒），无 Excalidraw 文件时使用 |
| `narration` | string | 旁白文字，用于生成字幕和配音 |

### 删除分镜

直接删除对应的 `.excalidraw` 和 `.md` 文件，重新运行 `npm run generate` 即可。

---

## 视觉规范配置

编辑 `public/storyboard/visual-spec.md` 的 Front Matter 来调整全局视觉风格：

```yaml
---
canvas_size: "1200x800"
style_tone: "简洁专业 + 科技感"
color_palette:
  primary: "#a5d8ff"
  secondary: "#d0bfff"
  accent: "#ffd8a8"
  success: "#b2f2bb"
  text: "#374151"
  title: "#1e40af"
font_sizes:
  title: 24
  body: 18
  code: 16
  caption: 14
layout:
  padding: 60
  min_node_size: "120x60"
  element_gap: 30
animation_speed: normal
---
```

修改后运行 `npm run generate:storyboard` 重新生成 `src/config/visualConfig.ts`。

> `src/config/storyboardScenes.ts` 和 `src/config/visualConfig.ts` 均为自动生成文件，请勿手动编辑。

---

## 字幕与配音

### 字幕生成

```bash
npm run generate:captions
```

- 读取 `public/storyboard/scenes/*.md` 中的 `narration` 字段
- 结合 Excalidraw 动画时长，均匀分配每行字幕的显示时间
- 输出到 `public/storyboard/captions.json`

### AI 语音合成（可选）

需要阿里云百炼 API Key，使用 Qwen3-TTS 模型：

```bash
npm run generate:voiceover
```

支持指定音色（默认 `Ethan`）：

```bash
npx ts-node --project scripts/tsconfig.json scripts/generate-voiceover.ts --voice Luna
```

可用音色：

| 音色名 | 风格 |
|--------|------|
| Cherry | 甜美女声 |
| Serena | 温柔女声 |
| Diana | 知性女声 |
| Luna | 活力女声 |
| Ethan | 沉稳男声（默认） |
| Marcus | 磁性男声 |
| Alexander | 大气男声 |
| Cedric | 亲切男声 |

生成结果：
- `public/storyboard/voiceover.wav` — 合并后的完整配音
- `public/storyboard/captions-tts.json` — 基于实际语音时长调整后的字幕

> 视频渲染时会优先使用 `captions-tts.json`，若不存在则回退到 `captions.json`。

---

## 渲染视频

### 预览

```bash
npm run dev
```

在 Remotion Studio 中实时预览，支持逐帧调试。

### 渲染输出

```bash
npx remotion render
```

默认输出到 `out/Storyboard.mp4`，分辨率 1920×1080，30fps。

### 自定义渲染参数

```bash
# 指定输出路径
npx remotion render src/index.ts Storyboard out/my-video.mp4

# 指定帧率
npx remotion render --fps 60

# 指定分辨率缩放
npx remotion render --scale 0.5
```

---

## 常用命令

| 命令 | 说明 |
|------|------|
| `npm install` | 安装依赖 |
| `npm run dev` | 启动 Remotion Studio 预览 |
| `npm run generate` | 一键生成场景配置 + 字幕 + 配音 |
| `npm run generate:storyboard` | 仅生成场景配置和视觉配置 |
| `npm run generate:captions` | 仅生成字幕文件 |
| `npm run generate:voiceover` | 仅生成 AI 配音 |
| `npx remotion render` | 渲染输出 MP4 |
| `npx remotion upgrade` | 升级 Remotion 版本 |
| `npm run lint` | 代码检查 |
| `npm test` | 运行单元测试 |
