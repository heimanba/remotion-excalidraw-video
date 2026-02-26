# Excalidraw Validation Checklist

> 保存前必须执行；任何一项失败都应先修复再写入文件。

## Pre-save Checklist

1. JSON 可解析，且根结构包含 `type/version/source/elements/appState/files`
2. `source` 固定值为 `https://excalidraw.com`
3. `elements` 非空，且每个元素 `id` 唯一
4. 每个元素包含 `customData.animate.order`
5. 文本元素使用 `fontFamily: 5`
6. 不包含禁用字段：`frameId/index/versionNonce/rawText`
7. 箭头元素包含 `points` 与 `endArrowhead`
8. **绑定双向一致**：容器 `boundElements` 中每个 `"type": "text"` 条目，对应文本元素的 `containerId` 必须等于该容器 `id`；文本 `containerId` 非 `null` 时，对应容器的 `boundElements` 必须包含该文本
9. **每个容器最多 1 个文本绑定**：`boundElements` 中 `"type": "text"` 条目不超过 1 条
10. **推荐不使用绑定**：文本用绝对坐标定位时，容器 `boundElements` 写 `null`，文本 `containerId` 写 `null`，避免对账失败

## Filename Validation

写入文件前必须处理：

- 文件名格式：`[主题].[类型].excalidraw`
- 主题名中的非法字符替换为 `-`（例如：`/ \ : * ? " < > |` 与换行）
- 连续分隔符压缩为单个 `-`
- 若同名已存在，追加后缀 `-v2`, `-v3`, ... 直到可写

## Failure Output Template

校验失败时使用以下格式反馈，便于自动修复重试：

- 失败项：`<规则编号或名称>`
- 元素：`<element id 或 root>`
- 原因：`<触发原因>`
- 建议修复：`<最小可执行修复动作>`
