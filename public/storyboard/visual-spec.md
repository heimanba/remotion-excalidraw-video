---
canvas_size: "1200x800"
style_tone: "简洁专业 + 科技感"
diagram_types:
  - flowchart
  - architecture
  - terminal
  - code-snippet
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

## 画布设置

- **尺寸**: 1200x800 像素
- **背景**: 深色主题（匹配终端环境）
- **留白**: 四周各 60px

## 色彩系统

| 用途 | 色值 | 说明 |
|------|------|------|
| 主色 | `#a5d8ff` | 节点填充、重点元素 |
| 次色 | `#d0bfff` | 连线、辅助元素 |
| 强调色 | `#ffd8a8` | CTA、高亮提示 |
| 成功色 | `#b2f2bb` | 完成状态、正向反馈 |
| 正文 | `#374151` | 说明文字 |
| 标题 | `#1e40af` | 深蓝色标题 |

## 字体层级

- **标题**: 24px，粗体
- **正文**: 18px，常规
- **代码**: 16px，等宽字体
- **注释**: 14px，灰色

## 图表类型偏好

1. **流程图** - 展示安装步骤、工作流程
2. **架构图** - 展示功能模块关系
3. **终端模拟** - 展示命令行交互
4. **代码片段** - 展示关键命令示例

## 视觉备注

- 终端界面使用深色背景（#1a1a2e）配合亮色文字
- 代码块使用等宽字体，语法高亮
- 图标风格统一使用线性图标
- 动画节奏保持 normal，避免过快切换
