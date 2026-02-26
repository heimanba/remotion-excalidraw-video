# Excalidraw Contract (Canonical)

> 本文件是 `excalidraw-diagram` 的结构契约单一来源（source of truth）。
> 只定义字段契约与约束，不包含示例与风格建议。

## Root JSON Structure (MUST)

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://excalidraw.com",
  "elements": [],
  "appState": {
    "gridSize": null,
    "viewBackgroundColor": "#ffffff"
  },
  "files": {}
}
```

## Global Element Rules

### MUST

所有元素必须包含以下字段：

- `id`, `type`, `x`, `y`, `width`, `height`, `angle`
- `strokeColor`, `backgroundColor`, `fillStyle`, `strokeWidth`, `strokeStyle`
- `roughness`, `opacity`, `groupIds`
- `seed`, `version`, `isDeleted`, `updated`, `link`, `locked`
- `customData.animate.order`

附加要求：

- `id` 全局唯一
- `updated` 固定为 `1`（不要时间戳）
- `source` 固定为 `https://excalidraw.com`

### SHOULD

- `customData.animate.duration` 建议设置；未设置默认按 `500ms` 处理

### MUST NOT

禁止字段：

- `frameId`
- `index`
- `versionNonce`
- `rawText`

## Type-Specific Rules

### rectangle / ellipse / diamond

#### MUST

- `boundElements` 取值：
  - 无绑定写 `null`
  - 有绑定写对象数组（例如 `[{ "id": "text-1", "type": "text" }]`）
- **每个容器最多绑定 1 个文本元素**（`"type": "text"` 条目最多 1 条）
- **双向一致**：若容器 `boundElements` 包含 `{ "id": "text-1", "type": "text" }`，则 `text-1` 的 `containerId` 必须等于该容器 `id`；反之亦然
- **推荐：文本独立定位，不使用绑定**——用绝对坐标 (x/y) 放置文本，容器 `boundElements` 写 `null`，文本 `containerId` 写 `null`。这样避免绑定对账问题，且布局更可控

#### SHOULD

- 可使用 `roundness`，推荐 `{ "type": 3 }`

### text

#### MUST

文本元素需要额外字段：

```json
{
  "text": "显示文本",
  "fontSize": 20,
  "fontFamily": 5,
  "textAlign": "center",
  "verticalAlign": "middle",
  "containerId": null,
  "originalText": "显示文本",
  "autoResize": true,
  "lineHeight": 1.25
}
```

- `containerId` 取值：
  - 独立文本（不绑定容器）写 `null`
  - 绑定到容器时写容器元素的 `id`（同时容器的 `boundElements` 必须包含该文本）

### arrow

#### MUST

箭头元素必须包含：

```json
{
  "points": [[0, 0], [120, 0]],
  "startArrowhead": null,
  "endArrowhead": "arrow"
}
```

#### OPTIONAL

- `startBinding`
- `endBinding`

## Animation Contract

### MUST

- 每个元素必须包含 `customData.animate.order`

### SHOULD

- `order` 数值越小越先出现
- 相同 `order` 同时出现
- `duration` 默认按 `500ms`
- 推荐顺序：标题 -> 主框架 -> 连线 -> 说明文本
