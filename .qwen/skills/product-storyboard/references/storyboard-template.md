# 分镜脚本模板（示例）

本文件仅提供可直接套用的模板示例。
字段约束与校验规则请查看：`storyboard-schema.md`。

> **重要约束**：所有文件必须使用 YAML frontmatter 格式（以 `---` 包裹），**禁止用表格或 blockquote 代替 frontmatter**。

## `index.md` 模板

```markdown
---
title: [视频标题]
content_type: [product/tutorial/concept/story/interview]
duration: [总时长，如 3分20秒]
scene_count: [分镜数量]
audience: 开发者
created_at: [YYYY-MM-DD]
source_url: [URL/文件路径/pasted-text]
---

# 分镜大纲

| 序号 | 类型 | 标题 | 时长 | 核心内容 |
|------|------|------|------|----------|
| 01 | opening | [开场标题] | 8s | [核心内容] |
| 02 | overview | [概览标题] | 20s | [核心内容] |
| ... | ... | ... | ... | ... |

## 分镜导航

- [[01|分镜 01: [开场标题]]]
- [[02|分镜 02: [概览标题]]]
- ...

## 元信息

- **总时长**: [X分X秒]
- **分镜数量**: [N]
- **内容类型**: [product/tutorial/concept/story/interview]
- **目标受众**: 开发者
- **创建日期**: [YYYY-MM-DD]
- **来源**: [URL/文件路径/pasted-text]
```

## `visual-spec.md` 模板

```markdown
---
canvas_size: 1200x800
style_tone: [简洁专业/活泼轻快/科技感]
diagram_types:
  - [流程图/思维导图/层级图/关系图/时间线]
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

# 全局视觉规范

> 本文件定义整个分镜的视觉风格，供 excalidraw-diagram 制作配图时参考，确保一致性。

## 视觉备注

[其他特殊要求，如品牌色、字体偏好、禁用颜色、图标风格等]
```

## `scenes/NN.md` 模板

```markdown
---
scene_id: scene-NN
index: [N]
type: [opening/overview/feature/demo/...]
title: [分镜标题]
duration: [秒]
narration: |
  [旁白文案，每句单独一行。]
  [口语化表达，单句建议不超过二十五字。]
---

# 分镜 NN: [分镜标题]

## 画面内容

| 属性 | 值 |
|------|-----|
| 景别 | [远景/全景/中景/近景/特写] |
| 运动 | [推/拉/摇/移/跟/固定/缩放] |
| 构图 | [三分法/对称/引导线/框架/居中] |
| 元素 | [UI界面/代码/图表/人物/动画] |

## 关键信息

- [要点1]
- [要点2]
- [要点3]

## 视觉元素

- [需要的图片/图标/动画]

## 转场

| 属性 | 值 |
|------|-----|
| 类型 | [fade/cut/wipe/zoom] |
| 目标 | [[NN+1|分镜 NN+1: [标题]]] |

## 备注

[其他说明或注意事项]
```

## 快速复制建议

- 先复制 `index.md` 模板并填好大纲
- 复制 `visual-spec.md` 模板并根据内容调性调整配色
- 再按大纲批量复制 `scenes/NN.md` 模板
- 完成后使用 `acceptance-criteria.md` 逐项检查