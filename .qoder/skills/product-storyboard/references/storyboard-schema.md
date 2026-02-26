# Storyboard Schema（字段契约）

本文件是分镜输出字段的唯一真源。所有生成结果必须符合本契约。

> **核心约束**：`index.md`、`visual-spec.md`、`scenes/NN.md` 必须使用 YAML frontmatter 格式（以 `---` 包裹元信息），**禁止使用表格或 blockquote 代替 frontmatter**。

## 目录结构契约

```text
public/storyboard/
├── index.md              ← 分镜大纲、导航、元信息
├── visual-spec.md        ← 全局视觉规范（独立文件）
├── scenes/               ← 分镜内容
│   ├── 01.md
│   ├── 02.md
│   └── ...
└── assets/               ← excalidraw 配图输出
    └── {scene}.excalidraw
```

约束：
- 分镜文件名必须是两位数字（`01.md`、`02.md`）
- `index.md` 中的分镜数量必须等于 `scenes/` 文件数量
- `visual-spec.md` 必须存在，包含全局视觉规范
- `assets/` 目录在生成分镜时预创建（可为空），供后续配图使用

## `index.md` Frontmatter 契约

必填字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `title` | string | 视频标题 |
| `content_type` | enum | `product/tutorial/concept/story/interview` |
| `duration` | string | 总时长（如 `3分20秒`） |
| `scene_count` | number | 分镜数量 |
| `audience` | string | 固定为 `开发者` |
| `created_at` | string | 日期，格式 `YYYY-MM-DD` |
| `source_url` | string | 来源 URL、文件路径或 `pasted-text` |

## `visual-spec.md` 全局视觉规范契约

独立的视觉规范文件，供 excalidraw-diagram 制作分镜配图时参考，确保一致性。

### Frontmatter 必填字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `canvas_size` | string | 画布尺寸，如 `1200x800` |
| `style_tone` | string | 整体风格基调，如 `简洁专业/活泼轻快/科技感` |
| `diagram_types` | list | 推荐使用的图表类型（参考 excalidraw-diagram 类型） |

### Frontmatter 可选字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `color_palette.primary` | string | 主色（节点/标题），默认 `#a5d8ff` |
| `color_palette.secondary` | string | 次色（连线/副标题），默认 `#d0bfff` |
| `color_palette.accent` | string | 强调色，默认 `#ffd8a8` |
| `color_palette.success` | string | 成功色，默认 `#b2f2bb` |
| `color_palette.text` | string | 正文色，默认 `#374151` |
| `color_palette.title` | string | 标题色，默认 `#1e40af` |
| `font_sizes.title` | number | 标题字号，默认 `24` |
| `font_sizes.body` | number | 正文字号，默认 `18` |
| `font_sizes.code` | number | 代码字号，默认 `16` |
| `font_sizes.caption` | number | 注释字号，默认 `14` |
| `layout.padding` | number | 四周留白像素，默认 `60` |
| `layout.min_node_size` | string | 节点最小尺寸，默认 `120x60` |
| `layout.element_gap` | number | 元素间距，默认 `30` |
| `animation_speed` | string | 动画节奏，`slow/normal/fast`，默认 `normal` |

### 正文内容

正文可包含 `## 视觉备注` 章节，记录其他视觉要求（品牌元素、字体偏好、禁用颜色等）。

## `index.md` 正文契约

必须包含以下章节：
1. `# 分镜大纲`（表格列：序号、类型、标题、时长、核心内容）
2. `## 分镜导航`（Obsidian 链接）
3. `## 元信息`（总时长、分镜数量、内容类型、目标受众、创建日期、来源）

## `scenes/NN.md` Frontmatter 契约

必填字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `scene_id` | string | 格式 `scene-NN` |
| `index` | number | 分镜序号，从 1 开始 |
| `type` | enum | 分镜类型代码 |
| `title` | string | 分镜标题 |
| `duration` | number | 秒 |
| `narration` | string | 解说词，使用 YAML 块标量（`\|`），详见 **Narration 文案规范** |

### Narration 文案规范（TTS/字幕友好）

Narration 字段用于生成字幕和 TTS 配音，需遵循以下规范：

**格式要求**：
- 使用 YAML 块标量（`|`）
- 每句单独一行，便于 TTS 断句和字幕逐句展示
- 单句建议不超过 25 字，避免字幕堆积、TTS 语速紧张
- 以中文句号（。）、问号（？）、感叹号（！）结尾

**文案原则**：

| 原则 | 说明 | 正确示例 | 错误示例 |
|------|------|----------|----------|
| 口语化 | 避免书面语和长从句 | 这个功能很实用。 | 此功能具有实用性。 |
| 缩写处理 | 英文缩写保留原文 | API 可以快速集成。 | 应用程序接口可以快速集成。 |
| 数字表达 | 小数字用中文，大数字用阿拉伯 | 只需三步就能完成。 | 只需3步就能完成。 |
| 停顿控制 | 用逗号控制语句节奏 | 首先，我们来看核心功能。 | 首先我们来看核心功能。 |
| 语气自然 | 避免过多语气词 | 接下来看第二个特性。 | 嗯，那个，接下来看第二个特性。 |
| 专业术语 | 技术术语保留英文原文 | 使用 React 构建界面。 | 使用反应式构建界面。 |

**示例**（句数根据分镜内容决定）：

```yaml
narration: |
  欢迎了解这款开发者工具。
  它能帮你快速构建现代应用。
```

## `scenes/NN.md` 正文契约

必须包含以下章节：
1. `# 分镜 NN: [标题]`
2. `## 画面内容`（景别、运动、构图、元素）
3. `## 关键信息`（至少 2 条）
4. `## 视觉元素`
5. `## 转场`
6. `## 备注`

## 枚举约束

### 分镜类型 `type`

可用值：
- `opening`
- `overview`
- `feature`
- `demo`
- `comparison`
- `explanation`
- `step`
- `exercise`
- `diagram`
- `case`
- `scene`
- `conflict`
- `resolution`
- `lesson`
- `question`
- `answer`
- `discussion`
- `summary`
- `closing`

### 画面字段建议值

- 景别：`远景/全景/中景/近景/特写`
- 运动：`推/拉/摇/移/跟/固定/缩放`
- 构图：`三分法/对称/引导线/框架/居中`

## 一致性校验规则

- `scene_id`、`index`、文件名三者一致
- `scene_count` 与实际分镜文件数一致
- `index.md` 时长总和应与所有 `duration` 秒数汇总匹配（允许 3 秒以内舍入误差）

## `visual-spec.md` 校验规则

**通过条件**（全部满足即为通过）：
1. 文件存在
2. frontmatter 包含 `canvas_size`（string）
3. frontmatter 包含 `style_tone`（string）
4. frontmatter 包含 `diagram_types`（list，至少 1 项）

其余字段（`color_palette`、`font_sizes`、`layout`、`animation_speed`）为可选，缺失时使用默认值，**不影响校验通过**。
