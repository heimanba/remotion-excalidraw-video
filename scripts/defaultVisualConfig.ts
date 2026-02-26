// Default visual configuration for storyboard generation
// This file serves as the single source of truth for default values

export interface ColorPalette {
  primary: string;
  secondary: string;
  accent: string;
  success: string;
  error: string;
  background: string;
  background_light: string;
  surface: string;
  text: string;
  text_secondary: string;
  text_dark: string;
  title?: string;
}

export interface FontSizes {
  title: number;
  subtitle: number;
  body: number;
  code: number;
  caption: number;
}

export interface Layout {
  padding: number;
  min_node_size: string;
  element_gap: number;
}

export interface VisualConfig {
  canvas_size: string;
  style_tone: string;
  diagram_types: string[];
  color_palette: ColorPalette;
  font_sizes: FontSizes;
  layout: Layout;
  animation_speed: string;
}

export const DEFAULT_VISUAL_CONFIG: VisualConfig = {
  canvas_size: "1200x800",
  style_tone: "",
  diagram_types: [],
  color_palette: {
    primary: "#2563eb",
    secondary: "#06b6d4",
    accent: "#f59e0b",
    success: "#10b981",
    error: "#ff6b6b",
    background: "#0f172a",
    background_light: "#ffffff",
    surface: "#1e293b",
    text: "#f8fafc",
    text_secondary: "#94a3b8",
    text_dark: "#1a1a1a",
  },
  font_sizes: {
    title: 32,
    subtitle: 24,
    body: 18,
    code: 16,
    caption: 14,
  },
  layout: {
    padding: 60,
    min_node_size: "120x60",
    element_gap: 40,
  },
  animation_speed: "normal",
};
