# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目定位

百度手机输入法皮肤（`.bds` / `.ini` / `.cnd` / `.pop` / `.css`）的可视化查看与改造工具。Vite + Vue 3 + TypeScript，无路由、无状态库。

主要用途是制作**左手布局皮肤**：官方皮肤模板按右手习惯排布，作者直接用这个工具修改皮肤里硬编码的坐标、样式和按键数据。`public/20260515/左-*` 是成品示例。格式规范以根目录 `百度手机输入法皮肤工具书V5.pdf` 为准。

## 常用命令

```powershell
npm install
npm run dev         # http://127.0.0.1:5173（vite.config.ts 固定了 IPv4）
npm run typecheck   # vue-tsc --noEmit
npm run build       # 类型检查 + 产物到 dist/
npm run preview     # 预览 dist/
node compareBDS.js <源文件夹> <输出文件>   # 打包 .bds（zip）
```

无测试、无 lint。`.claude/launch.json` 用 `npm run dev` 启动预览。

## 架构

### 入口与数据流

- `src/main.ts` 挂载 `src/App.vue`。
- `src/core/state.ts` 是唯一的响应式状态单例（`reactive`），组件直接 import 使用。
- 启动：`init()` → `migrateLegacyCache()` / `loadOptions()` → `loadSkin()` → `buildView()`。

`loadSkin()`（`src/core/skin.ts`）：

1. 先读 `localStorage`（key 就是文件 URL），没有才 `fetch` 文件。
2. 把 `gen.ini` 的 `PANEL/INPUT/CAND/HINT/MORE/LIST` 段作为默认值合并进键盘表。
3. 由 `board.CAND.LAYOUT_NAME` / `board.HINT.LAYOUT_NAME` 推导 `.cnd` / `.pop` 路径并加载。

`buildView()`（`src/core/render.ts`）把 INI 数据转成纯数据渲染模型 `RenderModel`：面板图层、按键、列表单元格、候选栏、候选栏图标。Vue 只负责把模型画出来。

### 路径约定（重要）

Vite 的静态目录是 `public/`，其中的文件在开发与构建后都位于站点根目录。因此 `op.dirBase` **不带 `public/` 前缀**，默认 `20251217`，完整路径形如 `20251217/port/py_9.ini`。

旧版缓存键是 `./public/...`，`storage.ts` 的 `migrateLegacyCache()` 会自动迁移。不要在 new code 里拼 `public/`。

### 渲染模型

- `StyleLayer` = 一个 `STYLE*` 的前景/背景：`nm` / `hl` 两组 `Piece`，外加可选的文字层。悬停切换完全由 CSS 完成（`style.css` 的 `.hoverable:hover ...`），不再绑定 JS 事件。
- 图片：`res/<名>.png` + `<名>.til`。`images.ts` 读 `SOURCE_RECT` 切图，有 `INNER_RECT` 时手写九宫格拉伸；结果按 `(png URL, 切片, 目标尺寸)` 缓存为 base64。
- 图标（`ICON*`）不走九宫格：按 `SOURCE_RECT` 原尺寸取图，再按 `SIZE` / `ANCHOR_TYPE` / `POS` 定位，逻辑在 `render.ts` 的 `buildIcon()`。
- 状态补丁：`getFinalKey()` 用 `STAT_STYLE` 里的状态码**精确匹配**（`S4` 不会误中 `S10`），命中后用 `TIPn` 的样式与功能覆盖基础键。
- 背景样式在状态补丁下也取 `TIPn` 的 `BACK_STYLE`（旧版这里有 bug）。

### 编辑与持久化

- 表单字段定义集中在 `src/core/fields.ts`：`KEY_FIELDS` / `ICON_FIELDS` / `LIST_FIELDS` / `CAND_FIELDS` / `STYLE_FIELDS` / `OFFSET_FIELDS`。新增字段时同时改 `types.ts` 和对应编辑器的展示即可。
- `setField(docName, section, key, value)` 写入内存 → `saveJson(URL, doc)` → 异步 `rebuildView()`。**所有 INI 值都是字符串。**
- `phoneOP` 保存界面选项与选中项；其他 localStorage 键是文件 URL，值是整个 INI 对象。
- 编辑只改浏览器缓存，不写磁盘；导出见 `src/core/exporter.ts` 与 `state.ts` 的 `downloadDoc` / `copyDoc` / `exportZip`。
- 缓存写入失败（配额等）由 `storage.ts` 的回调转成 toast，不再静默失败。

### 组件

- `App.vue`：三栏布局；`state.ui.left/right` 控制侧栏，窄屏（<1120px）默认收起，<980px 侧栏改为浮层。
- `AppHeader.vue`：模式切换（按键/图标/多键/列表/候选框）和全局操作。
- `FilePanel.vue`：路径、加载、下载/复制/清缓存、导出 ZIP。
- `SettingsPanel.vue`：状态补丁、候选字模拟、多选颜色、历史。
- `PreviewStage.vue`：自适应缩放、Ctrl+滚轮缩放、空白处拖拽平移。
- `PhonePreview.vue` / `LayerView.vue`：渲染模型与悬停切换。
- `Inspector.vue` + `editors/*`：各模式的字段编辑。
- `StyleField.vue` / `StyleEditor.vue`、`OffsetField.vue` / `OffsetEditor.vue`：`STYLE*` / `OFFSET*` 的内联编辑与互相复制。

## 已知限制

- 预览尚未绘制 `[INPUT]`、`[HINT]`（冒泡）、`[MORE]`；`[LIST]` 只画单元格，`BACK_STYLE`/`TYPE`/`SCROLL_STYLE` 未应用；动画和音效未处理。这些数据仍可加载、编辑和导出。
- 候选栏始终画在面板上方（对应 `TYPE=4`），未处理候选栏嵌入面板内部的模式。
- 导出的 zip 只含文本文件，不含 png/til 素材。
- 图片有独立缓存；修改磁盘上的素材后要点「从磁盘重载」才会刷新。

## 约定

- 皮肤内容一律通过 Vue 文本插值渲染，禁止 `innerHTML`（皮肤文件可能来自第三方）。
- 路径统一走 `src/core/skin.ts` 的 `joinPath`，不要手拼斜杠。
- 浏览器不提供目录列表；如需增加皮肤选择器，需要额外维护清单文件。
