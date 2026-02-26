#!/usr/bin/env python3
"""
Excalidraw PostProcess Script
校验并自动修复 Excalidraw 文件中的常见渲染问题

Usage:
    python postprocess.py <file.excalidraw> [--dry-run] [--verbose]
    python postprocess.py <directory> [--dry-run] [--verbose]  # 批量处理目录下所有 .excalidraw 文件
    
Options:
    --dry-run   只检测问题，不修复
    --verbose   显示详细信息
    --backup    修改前备份原文件（生成 .excalidraw.bak）
"""

import json
import sys
import uuid
import argparse
import re
from pathlib import Path
from typing import Any
from dataclasses import dataclass, field


@dataclass
class FixResult:
    """修复结果"""
    rule: str
    element_id: str
    issue: str
    fixed: bool
    detail: str = ""


@dataclass
class PostProcessReport:
    """处理报告"""
    file_path: str
    total_elements: int = 0
    issues_found: int = 0
    issues_fixed: int = 0
    results: list[FixResult] = field(default_factory=list)
    
    def add(self, result: FixResult):
        self.results.append(result)
        self.issues_found += 1
        if result.fixed:
            self.issues_fixed += 1


# 禁用字段列表
FORBIDDEN_FIELDS = ["frameId", "index", "versionNonce", "rawText"]

# 必填字段默认值
DEFAULT_ELEMENT_FIELDS = {
    "angle": 0,
    "strokeColor": "#1e1e1e",
    "backgroundColor": "transparent",
    "fillStyle": "solid",
    "strokeWidth": 2,
    "strokeStyle": "solid",
    "roughness": 1,
    "opacity": 100,
    "groupIds": [],
    "seed": 1,
    "version": 1,
    "isDeleted": False,
    "updated": 1,
    "link": None,
    "locked": False,
}

# 文本元素默认值
DEFAULT_TEXT_FIELDS = {
    "fontSize": 20,
    "fontFamily": 5,
    "textAlign": "center",
    "verticalAlign": "middle",
    "containerId": None,
    "autoResize": True,
    "lineHeight": 1.25,
}

# 字符宽度估算系数（基于 fontFamily: 5）
# 中文字符略宽于 fontSize（实际字体度量+渲染余量），英文/数字约等于 fontSize * 0.6
CHAR_WIDTH_RATIO_CJK = 1.1
CHAR_WIDTH_RATIO_ASCII = 0.6

# 绑定文本容器内边距（Excalidraw 默认约 5px 每侧）
BOUND_TEXT_PADDING = 5

# 容器安全边距（用于避免元素贴边）
SAFE_MARGIN = 16

# 箭头元素默认值
DEFAULT_ARROW_FIELDS = {
    "startArrowhead": None,
    "endArrowhead": "arrow",
}

# 风格基调 → roughness 映射
STYLE_TONE_ROUGHNESS: dict[str, int] = {
    "简洁专业": 0,
    "科技感": 0,
    "活泼轻快": 1,
    "手绘风": 2,
}

# 不参与调色板映射的颜色
PASSTHROUGH_COLORS = {"transparent", "#ffffff", "#000000", ""}

# 颜色映射最大 LAB 距离阈值（CIE76），超过则视为有意使用的非调色板色
# LAB 空间中 Delta E < 2.3 人眼难以分辨，> 5 明显可感知
# 设为 40 允许一定的色彩偏差但不会误修差异明显的颜色
MAX_STYLE_COLOR_DISTANCE = 40

# 暗色亮度阈值（填充亮度低于此值视为深色 UI 元素，跳过）
DARK_FILL_LUMINANCE = 60

# 亮色亮度阈值（文本亮度高于此值视为深色背景上的浅色文字，跳过）
BRIGHT_TEXT_LUMINANCE = 160


def generate_id() -> str:
    """生成唯一 ID"""
    return str(uuid.uuid4())[:8]


# === Visual Spec Parsing & Color Utilities ===


def _strip_quotes(s: str) -> str:
    if len(s) >= 2 and s[0] == s[-1] and s[0] in ('"', "'"):
        return s[1:-1]
    return s


def _coerce_yaml_value(value: str) -> Any:
    if not value:
        return value
    if value.lower() in ("true", "yes"):
        return True
    if value.lower() in ("false", "no"):
        return False
    if value.lower() in ("null", "none", "~"):
        return None
    try:
        return int(value)
    except ValueError:
        pass
    try:
        return float(value)
    except ValueError:
        pass
    return value


def _parse_frontmatter(content: str) -> dict:
    """Parse YAML-like frontmatter between --- delimiters (no external deps)."""
    lines = content.split("\n")
    in_fm = False
    fm_lines: list[str] = []
    for line in lines:
        if line.strip() == "---":
            if in_fm:
                break
            in_fm = True
            continue
        if in_fm:
            fm_lines.append(line)

    result: dict[str, Any] = {}
    current_key: str | None = None
    for line in fm_lines:
        if not line.strip() or line.strip().startswith("#"):
            continue
        indent = len(line) - len(line.lstrip())
        stripped = line.strip()
        if indent == 0 and ":" in stripped:
            key, _, value = stripped.partition(":")
            key = key.strip()
            value = value.strip()
            if value:
                result[key] = _coerce_yaml_value(_strip_quotes(value))
                current_key = None
            else:
                current_key = key
                result[key] = {}
        elif indent > 0 and current_key is not None:
            if stripped.startswith("- "):
                if not isinstance(result[current_key], list):
                    result[current_key] = []
                result[current_key].append(_strip_quotes(stripped[2:].strip()))
            elif ":" in stripped:
                key, _, value = stripped.partition(":")
                key = key.strip()
                value = _strip_quotes(value.strip())
                if isinstance(result[current_key], list):
                    result[current_key] = {}
                result[current_key][key] = _coerce_yaml_value(value)

    return result


def load_visual_spec(spec_path: str) -> dict | None:
    """Load visual-spec.md and return parsed frontmatter, or None on failure."""
    try:
        with open(spec_path, "r", encoding="utf-8") as f:
            content = f.read()
        spec = _parse_frontmatter(content)
        return spec if spec else None
    except (OSError, IOError):
        return None


def find_visual_spec(excalidraw_path: str) -> str | None:
    """Auto-detect visual-spec.md from storyboard directory structure.

    Expected: .../storyboard/assets/XX.excalidraw → .../storyboard/visual-spec.md
    """
    p = Path(excalidraw_path).resolve()
    if p.parent.name == "assets":
        spec = p.parent.parent / "visual-spec.md"
        if spec.exists():
            return str(spec)
    return None


def hex_to_rgb(hex_color: str) -> tuple[int, int, int] | None:
    """Convert #RRGGBB to (R, G, B)."""
    if not hex_color or not hex_color.startswith("#"):
        return None
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return None
    try:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    except ValueError:
        return None


def rgb_to_lab(rgb: tuple[int, int, int]) -> tuple[float, float, float]:
    """Convert RGB to CIE LAB color space for perceptually accurate color comparison.
    
    LAB 色彩空间更符合人眼感知，在这个空间中计算距离比 RGB 更准确。
    """
    # RGB to XYZ (sRGB with D65 illuminant)
    r, g, b = rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0
    
    # Apply gamma correction
    r = ((r + 0.055) / 1.055) ** 2.4 if r > 0.04045 else r / 12.92
    g = ((g + 0.055) / 1.055) ** 2.4 if g > 0.04045 else g / 12.92
    b = ((b + 0.055) / 1.055) ** 2.4 if b > 0.04045 else b / 12.92
    
    # Convert to XYZ
    x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
    y = (r * 0.2126729 + g * 0.7151522 + b * 0.0721750) / 1.00000
    z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883
    
    # XYZ to LAB
    def f(t: float) -> float:
        return t ** (1/3) if t > 0.008856 else (7.787 * t) + (16 / 116)
    
    L = (116 * f(y)) - 16
    a = 500 * (f(x) - f(y))
    b_val = 200 * (f(y) - f(z))
    
    return (L, a, b_val)


def color_distance(c1: tuple[int, int, int], c2: tuple[int, int, int]) -> float:
    """Calculate perceptual color distance using CIE76 formula in LAB space.
    
    比简单的 RGB 欧氏距离更符合人眼感知。
    """
    lab1 = rgb_to_lab(c1)
    lab2 = rgb_to_lab(c2)
    return ((lab1[0] - lab2[0]) ** 2 + (lab1[1] - lab2[1]) ** 2 + (lab1[2] - lab2[2]) ** 2) ** 0.5


def perceived_luminance(rgb: tuple[int, int, int]) -> float:
    """Perceived luminance (0-255) using ITU-R BT.601 weights."""
    return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]


def find_closest_color(target: str, palette: list[str]) -> str | None:
    target_rgb = hex_to_rgb(target)
    if target_rgb is None:
        return None
    best_color = None
    best_dist = float("inf")
    for candidate in palette:
        cand_rgb = hex_to_rgb(candidate)
        if cand_rgb is None:
            continue
        dist = color_distance(target_rgb, cand_rgb)
        if dist < best_dist:
            best_dist = dist
            best_color = candidate
    return best_color


def fix_root_structure(data: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """修复根结构"""
    required_root = {
        "type": "excalidraw",
        "version": 2,
        "source": "https://excalidraw.com",
        "elements": [],
        "appState": {"gridSize": None, "viewBackgroundColor": "#ffffff"},
        "files": {},
    }
    
    for key, default_value in required_root.items():
        if key not in data:
            report.add(FixResult(
                rule="root_structure",
                element_id="root",
                issue=f"缺失字段 '{key}'",
                fixed=not dry_run,
                detail=f"添加默认值: {default_value}"
            ))
            if not dry_run:
                data[key] = default_value
    
    # 修复 source
    if data.get("source") != "https://excalidraw.com":
        report.add(FixResult(
            rule="source_value",
            element_id="root",
            issue=f"source 值错误: {data.get('source')}",
            fixed=not dry_run,
            detail="修正为 https://excalidraw.com"
        ))
        if not dry_run:
            data["source"] = "https://excalidraw.com"
    
    return data


def fix_element_ids(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """修复重复的元素 ID"""
    seen_ids = set()
    id_mapping = {}  # 旧 ID -> 新 ID 的映射
    
    for elem in elements:
        elem_id = elem.get("id")
        if not elem_id or elem_id in seen_ids:
            old_id = elem_id or "(empty)"
            new_id = generate_id()
            report.add(FixResult(
                rule="unique_id",
                element_id=old_id,
                issue=f"ID 重复或为空: {old_id}",
                fixed=not dry_run,
                detail=f"生成新 ID: {new_id}"
            ))
            if not dry_run:
                if elem_id:
                    id_mapping[elem_id] = new_id
                elem["id"] = new_id
                elem_id = new_id
        seen_ids.add(elem_id)
    
    # 更新引用
    if not dry_run and id_mapping:
        for elem in elements:
            # 更新 containerId
            if elem.get("containerId") in id_mapping:
                elem["containerId"] = id_mapping[elem["containerId"]]
            # 更新 boundElements
            if elem.get("boundElements"):
                for bound in elem["boundElements"]:
                    if bound.get("id") in id_mapping:
                        bound["id"] = id_mapping[bound["id"]]
    
    return elements


def fix_dimensions(elem: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """修复宽高问题"""
    elem_id = elem.get("id", "unknown")
    elem_type = elem.get("type", "unknown")
    
    # 箭头类型不需要正的 width/height
    if elem_type == "arrow":
        return elem
    
    min_sizes = {
        "text": (20, 20),
        "rectangle": (50, 30),
        "ellipse": (50, 30),
        "diamond": (50, 30),
    }
    min_w, min_h = min_sizes.get(elem_type, (50, 30))
    
    width = elem.get("width", 0)
    height = elem.get("height", 0)
    
    if width <= 0:
        report.add(FixResult(
            rule="positive_dimension",
            element_id=elem_id,
            issue=f"width <= 0: {width}",
            fixed=not dry_run,
            detail=f"设置为 {min_w}"
        ))
        if not dry_run:
            elem["width"] = min_w
    
    if height <= 0:
        report.add(FixResult(
            rule="positive_dimension",
            element_id=elem_id,
            issue=f"height <= 0: {height}",
            fixed=not dry_run,
            detail=f"设置为 {min_h}"
        ))
        if not dry_run:
            elem["height"] = min_h
    
    return elem


def is_cjk_char(char: str) -> bool:
    """判断是否为 CJK 字符"""
    code = ord(char)
    return (
        0x4E00 <= code <= 0x9FFF or    # CJK 统一汉字
        0x3400 <= code <= 0x4DBF or    # CJK 扩展 A
        0x3000 <= code <= 0x303F or    # CJK 标点
        0xFF00 <= code <= 0xFFEF       # 全角字符
    )


def estimate_text_dimensions(text: str, font_size: int, line_height: float = 1.25) -> tuple[float, float]:
    """
    估算文本的宽度和高度
    返回 (width, height)
    """
    if not text:
        return (50, font_size * line_height)
    
    lines = text.split('\n')
    max_line_width = 0
    
    for line in lines:
        line_width = 0
        for char in line:
            if is_cjk_char(char):
                line_width += font_size * CHAR_WIDTH_RATIO_CJK
            else:
                line_width += font_size * CHAR_WIDTH_RATIO_ASCII
        max_line_width = max(max_line_width, line_width)
    
    height = len(lines) * font_size * line_height
    
    return (max_line_width, height)


def parse_target_resolution(value: str) -> tuple[int, int]:
    """解析分辨率字符串，格式如 1920x1080"""
    match = re.match(r"^\s*(\d+)\s*[xX]\s*(\d+)\s*$", value)
    if not match:
        raise ValueError(f"无效分辨率格式: {value}（期望如 1920x1080）")
    width = int(match.group(1))
    height = int(match.group(2))
    if width <= 0 or height <= 0:
        raise ValueError(f"分辨率必须为正整数: {value}")
    return (width, height)


def compute_scene_bbox(elements: list[dict]) -> tuple[float, float, float, float]:
    """计算场景整体边界框 (min_x, min_y, width, height)"""
    boxes = []
    for elem in elements:
        if elem.get("isDeleted"):
            continue
        x, y, w, h = get_element_bbox(elem)
        if w <= 0 or h <= 0:
            continue
        boxes.append((x, y, w, h))

    if not boxes:
        return (0, 0, 0, 0)

    min_x = min(x for x, _, _, _ in boxes)
    min_y = min(y for _, y, _, _ in boxes)
    max_x = max(x + w for x, _, w, _ in boxes)
    max_y = max(y + h for _, y, _, h in boxes)
    return (min_x, min_y, max_x - min_x, max_y - min_y)


def fix_text_dimensions(elem: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """修复文本元素的宽高（基于内容估算）"""
    if elem.get("type") != "text":
        return elem
    
    elem_id = elem.get("id", "unknown")
    text = elem.get("text", "")
    font_size = elem.get("fontSize", 20)
    line_height = elem.get("lineHeight", 1.25)
    
    if not text:
        return elem
    
    est_width, est_height = estimate_text_dimensions(text, font_size, line_height)
    
    # 绑定文本需要额外的容器内边距
    is_bound = elem.get("containerId") is not None
    if is_bound:
        est_width += BOUND_TEXT_PADDING * 2
    
    current_width = elem.get("width", 0)
    current_height = elem.get("height", 0)
    
    # 宽度校验：绑定文本使用更严格的阈值（过窄会导致文字截断）
    width_diff = abs(current_width - est_width) / max(est_width, 1)
    too_narrow = current_width < est_width
    threshold = 0.1 if (too_narrow and is_bound) else 0.2
    if width_diff > threshold:
        report.add(FixResult(
            rule="text_width",
            element_id=elem_id,
            issue=f"文本宽度不匹配: 当前 {current_width:.0f}, 估算 {est_width:.0f}" +
                  (" (绑定文本过窄可能截断)" if too_narrow and is_bound else ""),
            fixed=not dry_run,
            detail=f"修正为 {est_width:.0f}"
        ))
        if not dry_run:
            elem["width"] = round(est_width)
    
    # 高度偏差超过 20% 则修复
    height_diff = abs(current_height - est_height) / max(est_height, 1)
    if height_diff > 0.2:
        report.add(FixResult(
            rule="text_height",
            element_id=elem_id,
            issue=f"文本高度不匹配: 当前 {current_height:.0f}, 估算 {est_height:.0f}",
            fixed=not dry_run,
            detail=f"修正为 {est_height:.0f}"
        ))
        if not dry_run:
            elem["height"] = round(est_height)
    
    return elem


def fix_min_readable_font_size(
    elements: list[dict],
    report: PostProcessReport,
    dry_run: bool,
    target_resolution: tuple[int, int] | None,
) -> list[dict]:
    """
    基于目标输出分辨率检查最小可读字号：
    - 先估算场景缩放比例（场景 bbox -> 目标分辨率）
    - 约束输出字号不小于 16px
    - 对过小文本提升 fontSize，并同步修复 width/height
    """
    if target_resolution is None:
        return elements

    target_w, target_h = target_resolution
    _, _, scene_w, scene_h = compute_scene_bbox(elements)
    if scene_w <= 0 or scene_h <= 0:
        return elements

    render_scale = min(target_w / scene_w, target_h / scene_h)
    if render_scale <= 0:
        return elements

    min_output_font_size = 16
    required_source_font_size = max(12, min_output_font_size / render_scale)

    for elem in elements:
        if elem.get("type") != "text":
            continue
        text = elem.get("text", "")
        if not text.strip():
            continue

        elem_id = elem.get("id", "unknown")
        current_size = elem.get("fontSize", 20)
        if current_size + 0.01 >= required_source_font_size:
            continue

        new_size = max(current_size, int(round(required_source_font_size)))
        line_height = elem.get("lineHeight", 1.25)
        est_width, est_height = estimate_text_dimensions(text, new_size, line_height)
        if elem.get("containerId") is not None:
            est_width += BOUND_TEXT_PADDING * 2

        report.add(FixResult(
            rule="min_readable_font_size",
            element_id=elem_id,
            issue=(
                f"字号过小: 当前 {current_size}px，"
                f"按目标分辨率 {target_w}x{target_h} 估算至少 {required_source_font_size:.1f}px"
            ),
            fixed=not dry_run,
            detail=f"提升到 {new_size}px 并同步文本尺寸"
        ))
        if not dry_run:
            elem["fontSize"] = new_size
            elem["width"] = round(est_width)
            elem["height"] = round(est_height)

    return elements


def get_element_bbox(elem: dict) -> tuple[float, float, float, float]:
    """
    获取元素的边界框 (x, y, width, height)
    对 line 类型基于 points 计算 bounding box
    """
    elem_type = elem.get("type")
    
    if elem_type == "line" and elem.get("points"):
        origin_x = elem.get("x", 0)
        origin_y = elem.get("y", 0)
        points = elem["points"]
        xs = [origin_x + p[0] for p in points]
        ys = [origin_y + p[1] for p in points]
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)
        return (min_x, min_y, max_x - min_x, max_y - min_y)
    
    return (elem.get("x", 0), elem.get("y", 0), elem.get("width", 0), elem.get("height", 0))


def _clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))


# 可作为组内容器的元素类型
CONTAINER_TYPES = {"rectangle", "ellipse", "diamond", "line"}


def fix_bound_text_centering(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    修复绑定文本在容器内的定位
    仅自动修复 textAlign="center" 或 verticalAlign="middle" 的定位，
    left/right/top/bottom 对齐由于 padding 不确定，仅报告不自动修复
    """
    elem_map = {e["id"]: e for e in elements if "id" in e}

    for elem in elements:
        if elem.get("type") != "text":
            continue
        container_id = elem.get("containerId")
        if not container_id:
            continue

        container = elem_map.get(container_id)
        if not container:
            continue

        elem_id = elem.get("id", "unknown")
        text_align = elem.get("textAlign", "left")
        vertical_align = elem.get("verticalAlign", "top")

        cx = container.get("x", 0)
        cy = container.get("y", 0)
        cw = container.get("width", 0)
        ch = container.get("height", 0)
        tw = elem.get("width", 0)
        th = elem.get("height", 0)
        current_x = elem.get("x", 0)
        current_y = elem.get("y", 0)

        # 水平定位：仅自动修复 center
        if text_align == "center":
            expected_x = cx + (cw - tw) / 2
            if abs(current_x - expected_x) > 5:
                report.add(FixResult(
                    rule="bound_text_center_x",
                    element_id=elem_id,
                    issue=f"绑定文本水平位置偏移: x={current_x:.0f}, 应为 {expected_x:.0f}",
                    fixed=not dry_run,
                    detail=f"容器 '{container_id}' 内 textAlign='center'"
                ))
                if not dry_run:
                    elem["x"] = round(expected_x)

        # 垂直定位：仅自动修复 middle
        if vertical_align == "middle":
            expected_y = cy + (ch - th) / 2
            if abs(current_y - expected_y) > 5:
                report.add(FixResult(
                    rule="bound_text_center_y",
                    element_id=elem_id,
                    issue=f"绑定文本垂直位置偏移: y={current_y:.0f}, 应为 {expected_y:.0f}",
                    fixed=not dry_run,
                    detail=f"容器 '{container_id}' 内 verticalAlign='middle'"
                ))
                if not dry_run:
                    elem["y"] = round(expected_y)

    return elements


def fix_text_centering_in_group(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    修复组内文本的居中定位
    对于 textAlign="center" 且无 containerId 的文本，根据同组容器计算正确的 x 坐标
    对于 verticalAlign="middle" 且无 containerId 的文本，根据同组容器计算正确的 y 坐标
    注意：垂直居中仅在组内只有单个文本元素时才修复，避免误修多行文本布局
    """
    # 按 groupId 分组
    groups: dict[str, list[dict]] = {}
    for elem in elements:
        for gid in elem.get("groupIds", []):
            if gid not in groups:
                groups[gid] = []
            groups[gid].append(elem)
    
    for group_id, group_elements in groups.items():
        # 找到组内的容器元素（支持 line 类型）
        containers = [e for e in group_elements if e.get("type") in CONTAINER_TYPES]
        if not containers:
            continue
        
        # 选择面积最大的容器作为主容器（通过 bbox 计算）
        def container_area(c):
            _, _, w, h = get_element_bbox(c)
            return w * h
        
        main_container = max(containers, key=container_area)
        cx, cy, cw, ch = get_element_bbox(main_container)
        container_center_x = cx + cw / 2
        container_center_y = cy + ch / 2
        
        # 收集组内的文本元素（排除有 containerId 的）
        text_elements = [
            e for e in group_elements 
            if e.get("type") == "text" and not e.get("containerId")
        ]
        
        # 判断是否只有单个文本（用于垂直居中修复）
        single_text_in_group = len(text_elements) == 1
        
        # 修复组内的文本元素
        for elem in text_elements:
            elem_id = elem.get("id", "unknown")
            text_align = elem.get("textAlign", "left")
            vertical_align = elem.get("verticalAlign", "top")
            text_width = elem.get("width", 0)
            text_height = elem.get("height", 0)
            current_x = elem.get("x", 0)
            current_y = elem.get("y", 0)
            
            # 水平居中修复
            if text_align == "center":
                # 计算文本应该在的 x 位置（使文本中心与容器中心对齐）
                expected_x = container_center_x - text_width / 2
                offset = abs(current_x - expected_x)
                
                # 仅当偏差在合理范围内（5px~30%容器宽度）才自动修复
                # 偏差过大说明文本是故意放在非中心位置
                max_reasonable_offset = cw * 0.3
                if 5 < offset <= max_reasonable_offset:
                    report.add(FixResult(
                        rule="text_center_x",
                        element_id=elem_id,
                        issue=f"文本水平未居中: x={current_x:.0f}, 应为 {expected_x:.0f}",
                        fixed=not dry_run,
                        detail=f"调整 x 坐标使其在组 '{group_id}' 的容器中居中"
                    ))
                    if not dry_run:
                        elem["x"] = round(expected_x)
            
            # 垂直居中修复（仅当组内只有单个文本时才修复，避免误修多行文本布局）
            if vertical_align == "middle" and single_text_in_group:
                # 计算文本应该在的 y 位置（使文本中心与容器中心对齐）
                expected_y = container_center_y - text_height / 2
                offset = abs(current_y - expected_y)
                
                # 仅当偏差在合理范围内（5px~30%容器高度）才自动修复
                max_reasonable_offset = ch * 0.3
                if 5 < offset <= max_reasonable_offset:
                    report.add(FixResult(
                        rule="text_center_y",
                        element_id=elem_id,
                        issue=f"文本垂直未居中: y={current_y:.0f}, 应为 {expected_y:.0f}",
                        fixed=not dry_run,
                        detail=f"调整 y 坐标使其在组 '{group_id}' 的容器中居中"
                    ))
                    if not dry_run:
                        elem["y"] = round(expected_y)
    
    return elements


def fix_forbidden_fields(elem: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """删除禁用字段"""
    elem_id = elem.get("id", "unknown")
    
    for field in FORBIDDEN_FIELDS:
        if field in elem:
            report.add(FixResult(
                rule="forbidden_field",
                element_id=elem_id,
                issue=f"包含禁用字段: {field}",
                fixed=not dry_run,
                detail="已删除"
            ))
            if not dry_run:
                del elem[field]
    
    return elem


def fix_required_fields(elem: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """补充必填字段"""
    elem_id = elem.get("id", "unknown")
    elem_type = elem.get("type", "unknown")
    
    # 通用必填字段
    for field, default in DEFAULT_ELEMENT_FIELDS.items():
        if field not in elem:
            report.add(FixResult(
                rule="required_field",
                element_id=elem_id,
                issue=f"缺失必填字段: {field}",
                fixed=not dry_run,
                detail=f"添加默认值: {default}"
            ))
            if not dry_run:
                elem[field] = default
    
    # 文本元素特有字段
    if elem_type == "text":
        for field, default in DEFAULT_TEXT_FIELDS.items():
            if field not in elem:
                report.add(FixResult(
                    rule="text_required_field",
                    element_id=elem_id,
                    issue=f"文本元素缺失字段: {field}",
                    fixed=not dry_run,
                    detail=f"添加默认值: {default}"
                ))
                if not dry_run:
                    elem[field] = default
        
        # 确保 originalText 与 text 一致
        if "text" in elem and elem.get("originalText") != elem["text"]:
            if not dry_run:
                elem["originalText"] = elem["text"]
    
    # 箭头元素特有字段
    if elem_type == "arrow":
        for field, default in DEFAULT_ARROW_FIELDS.items():
            if field not in elem:
                report.add(FixResult(
                    rule="arrow_required_field",
                    element_id=elem_id,
                    issue=f"箭头元素缺失字段: {field}",
                    fixed=not dry_run,
                    detail=f"添加默认值: {default}"
                ))
                if not dry_run:
                    elem[field] = default
        
        # 确保 points 存在且有效
        if "points" not in elem or not elem["points"]:
            width = elem.get("width", 100)
            default_points = [[0, 0], [width, 0]]
            report.add(FixResult(
                rule="arrow_points",
                element_id=elem_id,
                issue="箭头缺失 points",
                fixed=not dry_run,
                detail=f"添加默认 points: {default_points}"
            ))
            if not dry_run:
                elem["points"] = default_points
    
    return elem


def fix_font_family(elem: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """修复字体设置"""
    if elem.get("type") != "text":
        return elem
    
    elem_id = elem.get("id", "unknown")
    font_family = elem.get("fontFamily")
    
    # fontFamily: 5 支持中文
    if font_family != 5:
        report.add(FixResult(
            rule="font_family",
            element_id=elem_id,
            issue=f"fontFamily 不是 5: {font_family}",
            fixed=not dry_run,
            detail="修正为 5（支持中文）"
        ))
        if not dry_run:
            elem["fontFamily"] = 5
    
    return elem


def fix_animate_order(elem: dict, report: PostProcessReport, dry_run: bool) -> dict:
    """确保动画顺序字段存在"""
    elem_id = elem.get("id", "unknown")
    
    if "customData" not in elem:
        elem["customData"] = {}
    
    if "animate" not in elem["customData"]:
        elem["customData"]["animate"] = {}
    
    if "order" not in elem["customData"]["animate"]:
        report.add(FixResult(
            rule="animate_order",
            element_id=elem_id,
            issue="缺失 customData.animate.order",
            fixed=not dry_run,
            detail="需要手动设置动画顺序"
        ))
        if not dry_run:
            elem["customData"]["animate"]["order"] = 999  # 默认放最后
    
    return elem


def fix_misaligned_bindings(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    检测并解除位置严重偏离容器的错误绑定
    当绑定文本的 x/y 与容器内的预期位置偏差过大时，说明文本是手动定位的，
    containerId 绑定不正确——会导致渲染器用文本 width 做裁剪区域从而截断文字。
    修复方式：移除 containerId 并清理容器的 boundElements。
    """
    elem_map = {e["id"]: e for e in elements if "id" in e}
    # 位置偏差超过此阈值（像素）视为手动定位，应解除绑定
    MISALIGN_THRESHOLD = 50

    for elem in elements:
        if elem.get("type") != "text":
            continue
        container_id = elem.get("containerId")
        if not container_id:
            continue

        container = elem_map.get(container_id)
        if not container:
            continue

        elem_id = elem.get("id", "unknown")
        text_align = elem.get("textAlign", "left")
        vertical_align = elem.get("verticalAlign", "top")

        cx = container.get("x", 0)
        cy = container.get("y", 0)
        cw = container.get("width", 0)
        ch = container.get("height", 0)
        tw = elem.get("width", 0)
        th = elem.get("height", 0)
        tx = elem.get("x", 0)
        ty = elem.get("y", 0)

        # 计算绑定文本的预期位置
        padding = 10
        if text_align == "center":
            expected_x = cx + (cw - tw) / 2
        elif text_align == "right":
            expected_x = cx + cw - tw - padding
        else:
            expected_x = cx + padding

        if vertical_align == "middle":
            expected_y = cy + (ch - th) / 2
        elif vertical_align == "bottom":
            expected_y = cy + ch - th - padding
        else:
            expected_y = cy + padding

        x_offset = abs(tx - expected_x)
        y_offset = abs(ty - expected_y)

        if x_offset > MISALIGN_THRESHOLD or y_offset > MISALIGN_THRESHOLD:
            report.add(FixResult(
                rule="misaligned_binding",
                element_id=elem_id,
                issue=f"绑定文本位置与容器严重不匹配 (偏移 x={x_offset:.0f}, y={y_offset:.0f})，"
                      f"containerId 绑定会导致文字被裁剪",
                fixed=not dry_run,
                detail=f"解除与容器 '{container_id}' 的绑定 (containerId → null)"
            ))
            if not dry_run:
                # 解除文本侧的绑定
                elem["containerId"] = None
                # 清理容器侧的 boundElements
                bound_elements = container.get("boundElements")
                if bound_elements:
                    container["boundElements"] = [
                        b for b in bound_elements if b.get("id") != elem_id
                    ]
                    if not container["boundElements"]:
                        container["boundElements"] = None

    return elements


def fix_bindings(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """修复绑定一致性"""
    elem_map = {e["id"]: e for e in elements if "id" in e}
    
    for elem in elements:
        elem_id = elem.get("id", "unknown")
        elem_type = elem.get("type")
        
        # 检查文本的 containerId
        if elem_type == "text":
            container_id = elem.get("containerId")
            if container_id:
                container = elem_map.get(container_id)
                if not container:
                    report.add(FixResult(
                        rule="binding_consistency",
                        element_id=elem_id,
                        issue=f"containerId 指向不存在的容器: {container_id}",
                        fixed=not dry_run,
                        detail="设置 containerId 为 null"
                    ))
                    if not dry_run:
                        elem["containerId"] = None
                else:
                    # 确保容器的 boundElements 包含此文本
                    bound_elements = container.get("boundElements") or []
                    text_bound = [b for b in bound_elements if b.get("id") == elem_id]
                    if not text_bound:
                        report.add(FixResult(
                            rule="binding_consistency",
                            element_id=elem_id,
                            issue=f"容器 {container_id} 的 boundElements 未包含此文本",
                            fixed=not dry_run,
                            detail="添加到容器的 boundElements"
                        ))
                        if not dry_run:
                            if container.get("boundElements") is None:
                                container["boundElements"] = []
                            container["boundElements"].append({"id": elem_id, "type": "text"})
        
        # 检查容器的 boundElements
        if elem_type in ["rectangle", "ellipse", "diamond"]:
            bound_elements = elem.get("boundElements")
            if bound_elements:
                for bound in bound_elements[:]:  # 使用切片复制以便修改
                    if bound.get("type") == "text":
                        text_id = bound.get("id")
                        text_elem = elem_map.get(text_id)
                        if not text_elem:
                            report.add(FixResult(
                                rule="binding_consistency",
                                element_id=elem_id,
                                issue=f"boundElements 引用不存在的文本: {text_id}",
                                fixed=not dry_run,
                                detail="从 boundElements 中移除"
                            ))
                            if not dry_run:
                                bound_elements.remove(bound)
                        elif text_elem.get("containerId") != elem_id:
                            report.add(FixResult(
                                rule="binding_consistency",
                                element_id=elem_id,
                                issue=f"文本 {text_id} 的 containerId 不匹配",
                                fixed=not dry_run,
                                detail=f"修正文本的 containerId 为 {elem_id}"
                            ))
                            if not dry_run:
                                text_elem["containerId"] = elem_id
                
                # 清理空的 boundElements
                if not dry_run and not bound_elements:
                    elem["boundElements"] = None
    
    return elements


def fix_visual_centering(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    修复跨组视觉居中：对不在组内但视觉上位于某容器范围内的 center 文本，
    根据最近的包围容器进行水平居中
    """
    # 收集所有已被组内居中处理过的文本 ID
    grouped_text_ids = set()
    for elem in elements:
        if elem.get("type") == "text" and elem.get("groupIds"):
            grouped_text_ids.add(elem.get("id"))

    # 收集所有可作为视觉容器的元素（有面积的矩形/椭圆等）
    potential_containers = []
    for elem in elements:
        if elem.get("type") in CONTAINER_TYPES:
            bx, by, bw, bh = get_element_bbox(elem)
            if bw > 0 and bh > 0:
                potential_containers.append((elem, bx, by, bw, bh))

    for elem in elements:
        if elem.get("type") != "text":
            continue
        if elem.get("id") in grouped_text_ids:
            continue
        if elem.get("textAlign") != "center":
            continue

        elem_id = elem.get("id", "unknown")
        tx = elem.get("x", 0)
        ty = elem.get("y", 0)
        tw = elem.get("width", 0)
        th = elem.get("height", 0)
        text_cx = tx + tw / 2
        text_cy = ty + th / 2

        # 找到包含此文本中心点的最小面积容器
        best_container = None
        best_area = float("inf")
        for container, bx, by, bw, bh in potential_containers:
            if container.get("id") == elem_id:
                continue
            if bx <= text_cx <= bx + bw and by <= text_cy <= by + bh:
                area = bw * bh
                if area < best_area:
                    best_area = area
                    best_container = (container, bx, by, bw, bh)

        if not best_container:
            continue

        container, bx, by, bw, bh = best_container
        container_center_x = bx + bw / 2
        expected_x = container_center_x - tw / 2

        if abs(tx - expected_x) > 5:
            report.add(FixResult(
                rule="visual_center_x",
                element_id=elem_id,
                issue=f"文本未在容器 '{container.get('id')}' 中居中: x={tx:.0f}, 应为 {expected_x:.0f}",
                fixed=not dry_run,
                detail=f"容器中心 x={container_center_x:.0f}, 文本宽度={tw}"
            ))
            if not dry_run:
                elem["x"] = round(expected_x)

    return elements


def fix_container_safe_margin(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    修复容器内元素贴边问题：
    - 找到被更大容器包裹且与内边距冲突的元素
    - 将元素夹紧到安全边距内
    - 若移动的是形状容器，同步移动其内部文本（保持标签相对位置）
    """
    containers = []
    for elem in elements:
        if elem.get("type") not in CONTAINER_TYPES:
            continue
        bx, by, bw, bh = get_element_bbox(elem)
        if bw <= 0 or bh <= 0:
            continue
        containers.append((elem, bx, by, bw, bh))

    # 先按面积从小到大，便于后续找“最小包裹容器”
    containers.sort(key=lambda item: item[3] * item[4])

    for elem in elements:
        elem_id = elem.get("id", "unknown")
        elem_type = elem.get("type")
        if elem_type not in CONTAINER_TYPES:
            continue

        ex, ey, ew, eh = get_element_bbox(elem)
        if ew <= 0 or eh <= 0:
            continue

        best_container = None
        best_area = float("inf")
        for container, cx, cy, cw, ch in containers:
            if container.get("id") == elem_id:
                continue
            # 跳过明显结构条（例如贴顶的 header）
            if abs(ey - cy) <= 2 and ew >= cw * 0.9:
                continue
            # 当前元素必须完全位于候选容器内
            if ex < cx or ey < cy or ex + ew > cx + cw or ey + eh > cy + ch:
                continue
            area = cw * ch
            if area < best_area:
                best_area = area
                best_container = (container, cx, cy, cw, ch)

        if not best_container:
            continue

        _, cx, cy, cw, ch = best_container
        min_x = cx + SAFE_MARGIN
        max_x = cx + cw - SAFE_MARGIN - ew
        min_y = cy + SAFE_MARGIN
        max_y = cy + ch - SAFE_MARGIN - eh
        if min_x > max_x or min_y > max_y:
            continue

        new_x = _clamp(ex, min_x, max_x)
        new_y = _clamp(ey, min_y, max_y)
        dx = new_x - ex
        dy = new_y - ey
        if abs(dx) < 0.5 and abs(dy) < 0.5:
            continue

        report.add(FixResult(
            rule="container_safe_margin",
            element_id=elem_id,
            issue=f"元素贴近容器边缘，最小安全边距应为 {SAFE_MARGIN}px",
            fixed=not dry_run,
            detail=f"位置 ({ex:.0f},{ey:.0f}) -> ({new_x:.0f},{new_y:.0f})"
        ))

        if not dry_run:
            old_bbox = (ex, ey, ew, eh)
            elem["x"] = round(new_x)
            elem["y"] = round(new_y)

            # 若移动的是形状容器，尝试同步移动容器内文本
            if elem_type in {"rectangle", "ellipse", "diamond"}:
                ox, oy, ow, oh = old_bbox
                for follower in elements:
                    if follower.get("id") == elem_id:
                        continue
                    if follower.get("type") != "text":
                        continue
                    if follower.get("containerId"):
                        continue
                    fx, fy, fw, fh = get_element_bbox(follower)
                    center_x = fx + fw / 2
                    center_y = fy + fh / 2
                    if ox <= center_x <= ox + ow and oy <= center_y <= oy + oh:
                        follower["x"] = round(follower.get("x", 0) + dx)
                        follower["y"] = round(follower.get("y", 0) + dy)

    return elements


def fix_roughness_consistency(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    检查同组内元素的 roughness 一致性
    如果组内存在混合的 roughness 值，统一为出现最多的那个值
    """
    groups: dict[str, list[dict]] = {}
    for elem in elements:
        for gid in elem.get("groupIds", []):
            if gid not in groups:
                groups[gid] = []
            groups[gid].append(elem)

    for group_id, group_elements in groups.items():
        # 只考虑形状元素（排除 text），text 的 roughness 对渲染无影响
        shape_elems = [e for e in group_elements if "roughness" in e and e.get("type") != "text"]
        if len(shape_elems) < 2:
            continue

        roughness_values = [e.get("roughness") for e in shape_elems]
        unique = set(roughness_values)
        if len(unique) <= 1:
            continue

        # 取出现最多的 roughness 值，平局时优先选 0（更干净）
        from collections import Counter
        counter = Counter(roughness_values)
        max_count = counter.most_common(1)[0][1]
        candidates = [v for v, c in counter.items() if c == max_count]
        dominant_roughness = min(candidates)  # 平局时选较小值（0=平滑）

        for elem in shape_elems:
            if elem.get("roughness") != dominant_roughness:
                elem_id = elem.get("id", "unknown")
                report.add(FixResult(
                    rule="roughness_consistency",
                    element_id=elem_id,
                    issue=f"组 '{group_id}' 内 roughness 不一致: {elem.get('roughness')} vs 主要值 {dominant_roughness}",
                    fixed=not dry_run,
                    detail=f"统一为 {dominant_roughness}"
                ))
                if not dry_run:
                    elem["roughness"] = dominant_roughness

    return elements


def fix_style_from_spec(
    elements: list[dict],
    report: PostProcessReport,
    dry_run: bool,
    spec: dict,
) -> list[dict]:
    """Enforce visual-spec palette, roughness, and font sizes across all elements.

    Automatically detects dark-context zones (terminal / code-block backgrounds)
    and skips color enforcement for elements inside them.
    """
    palette = spec.get("color_palette", {})
    font_sizes = spec.get("font_sizes", {})
    style_tone = str(spec.get("style_tone", ""))

    fill_colors = [
        v for k, v in palette.items()
        if k in ("primary", "secondary", "accent", "success") and isinstance(v, str)
    ]
    fill_colors_lower = [c.lower() for c in fill_colors]
    title_color = palette.get("title")
    text_color = palette.get("text")
    title_font_size = font_sizes.get("title", 24)
    min_font_size = font_sizes.get("caption", 14)

    target_roughness: int | None = None
    for tone_keyword, roughness_val in STYLE_TONE_ROUGHNESS.items():
        if tone_keyword in style_tone:
            target_roughness = roughness_val
            break

    # Pre-scan: identify dark-context zones (shapes with dark fill)
    dark_zones: list[tuple[float, float, float, float]] = []
    for elem in elements:
        if elem.get("type") in ("rectangle", "ellipse", "diamond"):
            bg = elem.get("backgroundColor", "transparent")
            rgb = hex_to_rgb(bg)
            if rgb and perceived_luminance(rgb) < DARK_FILL_LUMINANCE:
                dark_zones.append((
                    elem.get("x", 0), elem.get("y", 0),
                    elem.get("width", 0), elem.get("height", 0),
                ))

    def _in_dark_zone(e: dict) -> bool:
        ex, ey = e.get("x", 0), e.get("y", 0)
        for zx, zy, zw, zh in dark_zones:
            if zx <= ex <= zx + zw and zy <= ey <= zy + zh:
                return True
        return False

    for elem in elements:
        elem_id = elem.get("id", "unknown")
        elem_type = elem.get("type", "unknown")

        # --- Text strokeColor → spec palette ---
        if elem_type == "text" and title_color and text_color:
            stroke = elem.get("strokeColor", "")
            if stroke and stroke.lower() not in PASSTHROUGH_COLORS:
                stroke_rgb = hex_to_rgb(stroke)
                if stroke_rgb is None:
                    continue
                # Skip bright text (likely on dark background)
                if perceived_luminance(stroke_rgb) > BRIGHT_TEXT_LUMINANCE:
                    continue
                # Skip text inside dark-context zones
                if _in_dark_zone(elem):
                    continue
                fs = elem.get("fontSize", 16)
                expected = title_color if fs >= title_font_size else text_color
                if stroke.lower() == expected.lower():
                    continue
                expected_rgb = hex_to_rgb(expected)
                if expected_rgb and color_distance(stroke_rgb, expected_rgb) > MAX_STYLE_COLOR_DISTANCE:
                    continue
                report.add(FixResult(
                    rule="style_text_color",
                    element_id=elem_id,
                    issue=f"文本颜色 {stroke} 不符合视觉规范",
                    fixed=not dry_run,
                    detail=f"修正为 {expected}（基于字号 {fs}）",
                ))
                if not dry_run:
                    elem["strokeColor"] = expected

        # --- Shape backgroundColor → spec palette ---
        elif elem_type in ("rectangle", "ellipse", "diamond") and fill_colors:
            bg = elem.get("backgroundColor", "transparent")
            if bg and bg.lower() not in PASSTHROUGH_COLORS:
                if bg.lower() in fill_colors_lower:
                    continue
                bg_rgb = hex_to_rgb(bg)
                if bg_rgb is None:
                    continue
                # Skip dark fills (terminal/code backgrounds)
                if perceived_luminance(bg_rgb) < DARK_FILL_LUMINANCE:
                    continue
                closest = find_closest_color(bg, fill_colors)
                if not closest:
                    continue
                closest_rgb = hex_to_rgb(closest)
                if closest_rgb and color_distance(bg_rgb, closest_rgb) > MAX_STYLE_COLOR_DISTANCE:
                    continue
                report.add(FixResult(
                    rule="style_fill_color",
                    element_id=elem_id,
                    issue=f"填充色 {bg} 不在规范调色板",
                    fixed=not dry_run,
                    detail=f"映射为最近色 {closest}",
                ))
                if not dry_run:
                    elem["backgroundColor"] = closest

        # --- Roughness from style_tone ---
        if target_roughness is not None and elem_type not in ("text",):
            current = elem.get("roughness")
            if current is not None and current != target_roughness:
                report.add(FixResult(
                    rule="style_roughness",
                    element_id=elem_id,
                    issue=f"roughness={current} 与风格基调不一致",
                    fixed=not dry_run,
                    detail=f"修正为 {target_roughness}（{style_tone}）",
                ))
                if not dry_run:
                    elem["roughness"] = target_roughness

        # --- Font size floor from spec ---
        if elem_type == "text" and min_font_size:
            fs = elem.get("fontSize")
            if fs is not None and fs < min_font_size:
                report.add(FixResult(
                    rule="style_font_size",
                    element_id=elem_id,
                    issue=f"字号 {fs} 低于规范最小值 {min_font_size}",
                    fixed=not dry_run,
                    detail=f"修正为 {min_font_size}",
                ))
                if not dry_run:
                    elem["fontSize"] = min_font_size

    return elements


def fix_low_opacity(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """
    检查 opacity 过低的元素并给出警告
    对 opacity < 30 且非背景/装饰类元素发出警告（不自动修复，仅报告）
    """
    for elem in elements:
        opacity = elem.get("opacity", 100)
        elem_id = elem.get("id", "unknown")
        elem_type = elem.get("type", "unknown")

        if opacity < 30 and elem_type in ("text", "rectangle", "ellipse", "diamond"):
            # 检查是否是有内容意义的元素（文本或含文本绑定的容器）
            is_meaningful = elem_type == "text"
            if not is_meaningful:
                bound = elem.get("boundElements") or []
                is_meaningful = any(b.get("type") == "text" for b in bound)

            if is_meaningful:
                report.add(FixResult(
                    rule="low_opacity",
                    element_id=elem_id,
                    issue=f"元素 opacity 过低: {opacity}，可能导致难以辨认",
                    fixed=False,
                    detail="建议手动调整 opacity >= 30（此规则不自动修复）"
                ))

    return elements


def normalize_animate_orders(elements: list[dict], report: PostProcessReport, dry_run: bool) -> list[dict]:
    """规范化动画顺序（确保连续）"""
    # 收集所有 order
    orders = []
    for elem in elements:
        order = elem.get("customData", {}).get("animate", {}).get("order")
        if order is not None:
            orders.append((order, elem))
    
    if not orders:
        return elements
    
    # 按 order 排序
    orders.sort(key=lambda x: x[0])
    
    # 检查是否需要规范化
    expected = 1
    needs_normalize = False
    for order, _ in orders:
        if order != expected:
            needs_normalize = True
            break
        expected += 1
    
    if needs_normalize:
        report.add(FixResult(
            rule="animate_order_normalize",
            element_id="all",
            issue="动画顺序不连续",
            fixed=not dry_run,
            detail="重新排序为 1, 2, 3, ..."
        ))
        if not dry_run:
            for i, (_, elem) in enumerate(orders, 1):
                elem["customData"]["animate"]["order"] = i
    
    return elements


import shutil


def postprocess(
    file_path: str,
    dry_run: bool = False,
    verbose: bool = False,
    target_resolution: tuple[int, int] | None = (1920, 1080),
    visual_spec_path: str | None = None,
    backup: bool = False,
) -> PostProcessReport:
    """执行后处理。visual_spec_path 为 None 时自动从目录结构探测 visual-spec.md。"""
    report = PostProcessReport(file_path=file_path)
    
    # 备份原文件
    if backup and not dry_run:
        backup_path = file_path + ".bak"
        shutil.copy2(file_path, backup_path)
        if verbose:
            print(f"[backup] 已备份到: {backup_path}")
    
    # 读取文件
    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    
    report.total_elements = len(data.get("elements", []))
    
    # 加载视觉规范（显式指定 > 自动探测）
    visual_spec: dict | None = None
    spec_source = visual_spec_path or find_visual_spec(file_path)
    if spec_source:
        visual_spec = load_visual_spec(spec_source)
        if visual_spec and verbose:
            print(f"[visual-spec] 已加载: {spec_source}")
    
    # 修复根结构
    data = fix_root_structure(data, report, dry_run)
    
    elements = data.get("elements", [])
    
    # 修复元素 ID
    elements = fix_element_ids(elements, report, dry_run)
    
    # 逐元素修复
    for elem in elements:
        fix_dimensions(elem, report, dry_run)
        fix_text_dimensions(elem, report, dry_run)
        fix_forbidden_fields(elem, report, dry_run)
        fix_required_fields(elem, report, dry_run)
        fix_font_family(elem, report, dry_run)
        fix_animate_order(elem, report, dry_run)
    
    # 修复绑定文本在容器内的定位（优先于组内居中）
    elements = fix_bound_text_centering(elements, report, dry_run)
    
    # 修复组内文本居中（跳过有 containerId 的文本）
    elements = fix_text_centering_in_group(elements, report, dry_run)
    
    # 修复跨组视觉居中
    elements = fix_visual_centering(elements, report, dry_run)
    
    # 修复组内 roughness 一致性
    elements = fix_roughness_consistency(elements, report, dry_run)
    
    # 视觉规范一致性（当有 visual-spec.md 时）
    if visual_spec:
        elements = fix_style_from_spec(elements, report, dry_run, visual_spec)
    
    # 修复容器内元素安全边距
    elements = fix_container_safe_margin(elements, report, dry_run)

    # 修复目标分辨率下的最小可读字号
    elements = fix_min_readable_font_size(elements, report, dry_run, target_resolution)

    # 检查 opacity 过低
    elements = fix_low_opacity(elements, report, dry_run)
    
    # 检测并解除位置严重偏离的错误绑定（必须在 fix_bindings 之前）
    elements = fix_misaligned_bindings(elements, report, dry_run)
    
    # 修复绑定关系一致性
    elements = fix_bindings(elements, report, dry_run)
    
    # 规范化动画顺序
    elements = normalize_animate_orders(elements, report, dry_run)
    
    data["elements"] = elements
    
    # 保存文件
    if not dry_run and report.issues_fixed > 0:
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    
    return report


def print_report(report: PostProcessReport, verbose: bool = False):
    """打印报告"""
    print(f"\n{'='*60}")
    print(f"Excalidraw PostProcess Report")
    print(f"{'='*60}")
    print(f"文件: {report.file_path}")
    print(f"元素总数: {report.total_elements}")
    print(f"发现问题: {report.issues_found}")
    print(f"已修复: {report.issues_fixed}")
    print(f"{'='*60}")
    
    if verbose and report.results:
        print("\n详细信息:")
        for r in report.results:
            status = "[FIXED]" if r.fixed else "[SKIP]"
            print(f"  {status} [{r.rule}] {r.element_id}: {r.issue}")
            if r.detail:
                print(f"         -> {r.detail}")
    
    if report.issues_found == 0:
        print("\n文件校验通过，无需修复。")
    elif report.issues_fixed == report.issues_found:
        print("\n所有问题已自动修复。")
    else:
        print(f"\n注意: {report.issues_found - report.issues_fixed} 个问题未修复（dry-run 模式或需手动处理）")


def main():
    parser = argparse.ArgumentParser(
        description="校验并自动修复 Excalidraw 文件中的常见渲染问题"
    )
    parser.add_argument("path", help="要处理的 .excalidraw 文件或目录路径")
    parser.add_argument("--dry-run", action="store_true", help="只检测问题，不修复")
    parser.add_argument("--verbose", "-v", action="store_true", help="显示详细信息")
    parser.add_argument("--backup", action="store_true", help="修改前备份原文件（生成 .excalidraw.bak）")
    parser.add_argument(
        "--target-resolution",
        default="1920x1080",
        help="目标输出分辨率，如 1920x1080；用于可读字号检查（设为 none 可关闭）",
    )
    parser.add_argument(
        "--visual-spec",
        default=None,
        help="visual-spec.md 路径；未指定时自动从目录结构探测",
    )
    
    args = parser.parse_args()
    
    input_path = Path(args.path)
    if not input_path.exists():
        print(f"错误: 路径不存在 - {input_path}")
        sys.exit(1)
    
    # 收集要处理的文件
    files_to_process: list[Path] = []
    if input_path.is_dir():
        files_to_process = list(input_path.glob("**/*.excalidraw"))
        if not files_to_process:
            print(f"警告: 目录中没有找到 .excalidraw 文件 - {input_path}")
            sys.exit(0)
        print(f"找到 {len(files_to_process)} 个 .excalidraw 文件")
    else:
        if input_path.suffix != ".excalidraw":
            print(f"警告: 文件扩展名不是 .excalidraw - {input_path}")
        files_to_process = [input_path]
    
    try:
        target_resolution: tuple[int, int] | None
        if str(args.target_resolution).lower() == "none":
            target_resolution = None
        else:
            target_resolution = parse_target_resolution(args.target_resolution)

        # 批量处理并汇总结果
        total_issues_found = 0
        total_issues_fixed = 0
        has_unfixed = False
        
        for file_path in files_to_process:
            report = postprocess(
                str(file_path),
                dry_run=args.dry_run,
                verbose=args.verbose,
                target_resolution=target_resolution,
                visual_spec_path=args.visual_spec,
                backup=args.backup,
            )
            print_report(report, verbose=args.verbose)
            total_issues_found += report.issues_found
            total_issues_fixed += report.issues_fixed
            if report.issues_found > report.issues_fixed:
                has_unfixed = True
        
        # 批量处理汇总
        if len(files_to_process) > 1:
            print(f"\n{'='*60}")
            print(f"批量处理汇总")
            print(f"{'='*60}")
            print(f"处理文件数: {len(files_to_process)}")
            print(f"总发现问题: {total_issues_found}")
            print(f"总已修复: {total_issues_fixed}")
            print(f"{'='*60}")
        
        # 返回码: 0=无问题或全部修复, 2=有问题未修复
        if has_unfixed:
            sys.exit(2)
        else:
            sys.exit(0)
            
    except json.JSONDecodeError as e:
        print(f"错误: JSON 解析失败 - {e}")
        sys.exit(1)
    except Exception as e:
        print(f"错误: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
