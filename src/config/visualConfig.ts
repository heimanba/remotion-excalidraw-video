// 此文件由 scripts/generate-storyboard-config.ts 自动生成，请勿手动编辑
// 接口类型定义见 scripts/defaultVisualConfig.ts

export const VISUAL_CONFIG = {
  "canvas_size": "1200x800",
  "style_tone": "简洁专业 + 科技感",
  "diagram_types": [
    "flowchart",
    "architecture",
    "terminal",
    "code-snippet"
  ],
  "color_palette": {
    "primary": "#a5d8ff",
    "secondary": "#d0bfff",
    "accent": "#ffd8a8",
    "success": "#b2f2bb",
    "error": "#ff6b6b",
    "background": "#0f172a",
    "background_light": "#ffffff",
    "surface": "#1e293b",
    "text": "#374151",
    "text_secondary": "#94a3b8",
    "text_dark": "#1a1a1a",
    "title": "#1e40af"
  },
  "font_sizes": {
    "title": 24,
    "subtitle": 24,
    "body": 18,
    "code": 16,
    "caption": 14
  },
  "layout": {
    "padding": 60,
    "min_node_size": "120x60",
    "element_gap": 30
  },
  "animation_speed": "normal"
} as const;

// 从配置派生的主题颜色，供各组件统一使用
export const THEME_COLORS = {
  light: {
    background: VISUAL_CONFIG.color_palette.background_light,
    text: VISUAL_CONFIG.color_palette.text_dark,
  },
  dark: {
    background: VISUAL_CONFIG.color_palette.background,
    text: VISUAL_CONFIG.color_palette.text,
  },
} as const;
