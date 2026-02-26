# Playwright-cli 使用指南

本文件用于"文档抓取"能力，不负责分镜模板或字段定义。

## 核心概念：ref 机制

playwright-cli 通过 `snapshot` 命令获取页面元素的 ref（如 `e1`, `e15`），后续操作使用 ref 定位元素。

## MVP 最小抓取路径

适用于大多数公开文档页面，优先执行以下流程：

```bash
# 1) 打开浏览器并导航到目标页面
playwright-cli open https://docs.example.com/intro

# 2) 获取页面快照（包含可交互元素的 ref）
playwright-cli snapshot

# 3) 提取正文（优先 main，失败则回退 body）
playwright-cli eval "document.querySelector('main')?.innerText || document.body.innerText"

# 4) 提取标题层级（用于章节结构）
playwright-cli eval "Array.from(document.querySelectorAll('h1,h2,h3')).map(el => el.textContent?.trim()).filter(Boolean)"

# 5) 关闭浏览器
playwright-cli close
```

## 进阶抓取（按需使用）

### 多页文档抓取

```bash
# 1) 打开文档首页
playwright-cli open https://docs.example.com

# 2) 获取快照
playwright-cli snapshot

# 3) 提取导航链接
playwright-cli eval "Array.from(document.querySelectorAll('nav a')).map(a => a.href).filter(Boolean)"

# 4) 逐页抓取
playwright-cli goto https://docs.example.com/page1
playwright-cli eval "document.querySelector('main')?.innerText || document.body.innerText"

playwright-cli goto https://docs.example.com/page2
playwright-cli eval "document.querySelector('main')?.innerText || document.body.innerText"
```

### 动态内容处理

```bash
# 获取快照查看元素 ref
playwright-cli snapshot

# 如需点击展开，使用 snapshot 返回的 ref
playwright-cli click e3

# 必要时滚动触发懒加载
playwright-cli eval "window.scrollTo(0, document.body.scrollHeight)"

# 再次获取快照查看新内容
playwright-cli snapshot
```

### 提取代码块与图片

```bash
# 提取代码块
playwright-cli eval "Array.from(document.querySelectorAll('pre code')).map(code => ({ language: code.className, content: code.textContent }))"

# 提取图片
playwright-cli eval "Array.from(document.querySelectorAll('img')).map(img => ({ src: img.src, alt: img.alt }))"
```

### 表单填写

```bash
# 获取快照查看表单元素 ref
playwright-cli snapshot

# 填写表单（使用 ref）
playwright-cli fill e1 "user@example.com"
playwright-cli fill e2 "password123"

# 点击提交
playwright-cli click e3

# 查看结果
playwright-cli snapshot
```

## 常见问题

### 需要登录

```bash
# 打开登录页
playwright-cli open https://example.com/login

# 获取快照查看表单 ref
playwright-cli snapshot

# 填写登录表单
playwright-cli fill e1 "username"
playwright-cli fill e2 "password"
playwright-cli click e3

# 保存登录状态
playwright-cli state-save auth.json

# 后续复用登录态
playwright-cli state-load auth.json
playwright-cli goto https://example.com/docs
```

### 多标签页操作

```bash
# 打开新标签页
playwright-cli tab-new https://example.com/other

# 查看所有标签页
playwright-cli tab-list

# 切换到第一个标签页
playwright-cli tab-select 0

# 关闭当前标签页
playwright-cli tab-close
```

## 附录：常用命令速查

### 核心命令
```bash
playwright-cli open [url]          # 打开浏览器（可选直接导航）
playwright-cli goto <url>          # 导航到 URL
playwright-cli snapshot            # 获取页面快照和元素 ref
playwright-cli eval "<js>"         # 执行 JavaScript
playwright-cli eval "<js>" <ref>   # 在指定元素上执行 JS
playwright-cli close               # 关闭浏览器
```

### 交互命令
```bash
playwright-cli click <ref>         # 点击元素
playwright-cli dblclick <ref>      # 双击元素
playwright-cli fill <ref> <text>   # 填充输入框
playwright-cli type <text>         # 输入文本
playwright-cli press Enter         # 按键（Enter/ArrowDown 等）
playwright-cli hover <ref>         # 悬停
playwright-cli select <ref> <val>  # 选择下拉选项
playwright-cli check <ref>         # 勾选复选框
playwright-cli uncheck <ref>       # 取消勾选
```

### 导航命令
```bash
playwright-cli go-back             # 后退
playwright-cli go-forward          # 前进
playwright-cli reload              # 刷新
```

### 标签页命令
```bash
playwright-cli tab-new [url]       # 新建标签页
playwright-cli tab-list            # 列出标签页
playwright-cli tab-select <index>  # 切换标签页
playwright-cli tab-close [index]   # 关闭标签页
```

### 存储命令
```bash
playwright-cli state-save [file]   # 保存状态
playwright-cli state-load <file>   # 加载状态
playwright-cli cookie-list         # 列出 cookies
playwright-cli localstorage-list   # 列出 localStorage
```

### 截图/PDF
```bash
playwright-cli screenshot          # 截图
playwright-cli screenshot <ref>    # 截取元素
playwright-cli pdf --filename=x.pdf # 导出 PDF
```