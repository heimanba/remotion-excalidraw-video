# Excalidraw Style Guide

> 本文件定义视觉与可读性建议（SHOULD），不定义结构契约。

## Text & Readability

- 所有文本元素使用 `fontFamily: 5`（Excalifont）
- 字号下限：标题 >= 20，正文 >= 16，辅助注释 >= 14（绝不低于 14）
- `lineHeight` 使用 `1.25`
- 禁止 Emoji（用形状与颜色表达语义）
- 默认保留原文标点，不强制替换 `"` 或 `()`
- 仅在用户明确要求视觉风格化时，可选替换：
  - `"` -> `『』`
  - `()` -> `「」`

## Layout

- 四周保留 50-80px 留白
- 节点最小尺寸（有文字时）：`120 x 60`
- 元素间最小间距：20-30px，避免重叠
- 独立文本居中可估算：
  - `estimatedWidth = text.length * fontSize * 0.5`（CJK 可按 `* 1.0`）
  - `x = centerX - estimatedWidth / 2`

## Color Palette

### 文字颜色（`strokeColor` for text）

| 用途 | 色值 |
|------|------|
| 标题 | `#1e40af` |
| 副标题/连接说明 | `#3b82f6` |
| 正文 | `#374151` |
| 强调 | `#f59e0b` |

### 形状填充色（`backgroundColor`, `fillStyle: "solid"`）

| 语义 | 色值 |
|------|------|
| 主要节点/输入 | `#a5d8ff` |
| 成功/输出 | `#b2f2bb` |
| 待处理/依赖 | `#ffd8a8` |
| 中间处理 | `#d0bfff` |
| 错误/关键 | `#ffc9c9` |
| 备注/决策 | `#fff3bf` |

## Contrast Rules

- 白底文字最浅不低于 `#757575`
- 浅底色上使用深色文字，不用低对比浅色字
