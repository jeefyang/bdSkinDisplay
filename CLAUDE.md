# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目定位

百度手机输入法皮肤（`.bds` / `.zip` / `.ini` / `.cnd` / `.pop` / `.css`）的可视化查看与改造工具。Vite + Vue 3 + TypeScript，无路由、无状态库。

主要用途是制作**左手布局皮肤**：官方皮肤模板按右手习惯排布，作者直接把皮肤包拖进来，修改写死在 INI 里的坐标、样式和按键数据。`public/20260515/左-*` 是成品示例，只作为测试素材，运行时不从 `public/` 读取皮肤。格式规范以根目录 `百度手机输入法皮肤工具书V5.pdf` 为准。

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
- 启动：`init()` → `openDb()` / `listSkins()` → 读 `settings.activeSkinId` → `activateSkin(id)` → `buildView()`。
- 没有皮肤时显示空状态，不再自动加载示例。

`activateSkin(id)`（`state.ts`）：

1. `flushPending()` 落盘待写修改。
2. `vfs.setActiveSkin(meta)`，Detect layout（`layout.ts`）得到 `roles`（board / gen / css / cand / hint / resDir）。
3. 用 `vfs.loadDocs` 读出所有 `.ini` 文档，填 `workingDocs` 与 `docs`。
4. 读 `working` 变体的路径集合填 `dirtyPaths`，重建文件树与预览。

`buildView()`（`src/core/render.ts`）把 INI 数据转成纯数据渲染模型 `RenderModel`：面板图层、按键、列表单元格、候选栏、候选栏图标。Vue 只负责把模型画出来。

### 数据层（IndexedDB）

数据库 `bd-skin-display`，`src/core/db.ts`：

- `skins`（keyPath `id`）：`SkinMeta`，含 `nameKey` 唯一索引、`boardPath`、`assetRevision`、`manifest`。
- `files`（keyPath `[skinId, variant, path]`）：`SkinFileRecord`，`variant` 为 `original` / `working`。`blob` 保留原始字节，文本文件另存解码后的 `text` / `encoding` / `eol` / `bom`。
- `settings`：只有 `activeSkinId`。

**双副本是写时复制**：`original` 每个文件一行，导入后不再变；`working` 只存被改过的文件。读取走 `getRenderRow`（working 不存在就回退 original）。「恢复原始」= 删 working 行；「覆盖原始」= `promotePaths` 把 working 写进 original 再删 working 行。

### 归档与文件识别

- `archive.ts`：`parseArchive` 用 JSZip 解压，跳过 `__MACOSX/`、`.DS_Store`、`Thumbs.db`、点开头条目；`importArchive` 识别布局、写 original 行；`exportSkin` 导出原始包或修改包。
- `codec.ts`：`classifyFile` 判定 ini/text/image/audio/binary；文本先按严格 UTF-8 解码，失败回退 GB18030；编码时保留原 `eol` / `bom`。
- `layout.ts`：board 候选 = 同目录有 `gen.ini` 且含 `[PANEL]`/`[KEY1]` 的 INI；评分偏好 `port`、`py_9.ini`。`resDir` 按「方向目录 → 主题目录 → 根目录」取第一个含 `.css` 的 `res`，所以 `port/res` 与 `land/res` 各自有 `default.css` 时不会串。cand/hint 由 board 的 `LAYOUT_NAME` 推导，大小写不敏感匹配。
- `tree.ts`：`buildFileTree` 把 manifest 路径变成目录/文件树；`paths.ts` 统一 `joinPath` / 名称清洗 / 唯一名生成。
- `vfs.ts`：当前皮肤上下文，负责 `readText` / `readBlob` / `assetUrl`；object URL 缓存的键包含 `${skinId}:${variant}:${assetRevision}`，切皮肤、切变体、覆盖、恢复时 `releaseAssets()`。
- `lint.ts`：皮肤体检。检查 `*_NUM` 声明与实际段数、`_STYLE`/`POS_TYPE`/`STAT_STYLE`/`LAYOUT_NAME` 引用、空值、重复键、全角标点、换行符、切片重叠与越界、素材数量、`Token.txt`。只读当前变体，不改文件。`HealthDialog` 的「一键修复」只自动修正 `.til` 的 `GLOBAL.TILE_NUM`（有唯一正确答案），改前用确认框列出每个文件的新旧值。
- `refs.ts`：从当前文档重建轻量引用索引（样式 → 引用位置、偏移 → `POS_TYPE`、png → `STYLE`），供样式链跳转和反查使用。

### 编辑与持久化

- 表单字段定义集中在 `src/core/fields.ts`：`KEY_FIELDS` / `ICON_FIELDS` / `LIST_FIELDS` / `CAND_FIELDS` / `STYLE_FIELDS` / `OFFSET_FIELDS`。新增字段时同时改 `types.ts` 和对应编辑器的展示。
- `setField(role, section, key, value)` 修改 `workingDocs` → `scheduleFlush(path)`（约 300ms 去抖）→ 写 working 行 → `rebuildView()`。**所有 INI 值都是字符串。**
- 修改后文本与原文件相同则删除 working 行并清 dirty，避免无意义副本。
- 几何编辑：预览里可直接拖动按键、拖八个手柄改 `VIEW_RECT`；选中后方向键 ±1、`Shift` ±10、`Ctrl+方向` 改宽高。`op.dragKeys` 默认关闭，此时点击只选中按键，不进入拖拽。`moveKeys` / `resizeKeys` / `setKeyRect` 会同步平移或等比缩放 `TOUCH_RECT`。
- 跨布局同步：`op.syncLayouts` 打开后，几何改动会复制到同目录的其它布局和同名布局；只同步“改动前坐标与本键完全相同”的按键，跨分辨率/方向按面板尺寸比例换算。
- 引用跳转：`seekStyle` / `seekOffset` / `seekImage` / `navigateRef` 改 `activePath` 与选中项，不写文件；`navStack` 记录返回栈（`Alt+←` / 检查器 ← 按钮）。`refs.ts` 的 `buildRefIndex` 在 `rebuildView` 时重建，供样式反查、图片反查使用。
- 结构编辑：`deleteKey` 删除后自动补位重排 `KEYn`，`duplicateKey` 追加到末尾，`renameKey` 改号；`syncCounts` 按实际段数回写 `KEY_NUM` / `TIP_NUM` / `OFFSET_NUM` / `ICON_NUM` / `STYLE_NUM`（`LIST_NUM` 表示可见格数，不自动改）。
- 界面主题：`op.theme` 为 `auto` / `light` / `dark`，`applyTheme()` 写 `<html data-theme>` 并同步 `theme-color`；颜色全部走 `style.css` 顶部的 CSS 变量，浅色主题由 `:root[data-theme='light']` 覆盖。
- 界面选项与选中项存 localStorage（`phoneUI`），不存 IndexedDB。
- 导出：`exportVariant('original'|'working')`、`exportCurrentFile()`；未修改文件直接使用原始 Blob，字节不变。
- 结构化编辑过的文件由 `jsonToIni` 重新生成，会丢注释和键顺序；这是已知取舍。

### 渲染模型

- `StyleLayer` = 一个 `STYLE*` 的前景/背景：`nm` / `hl` 两组 `Piece`，外加可选的文字层。悬停切换完全由 CSS 完成（`style.css` 的 `.hoverable:hover ...`）。
- 图片：`res/<名>.png` + `<名>.til`。`images.ts` 读 `SOURCE_RECT` 切图，有 `INNER_RECT` 时手写九宫格拉伸；结果缓存为 base64。
- 图标（`ICON*`）不走九宫格：按 `SOURCE_RECT` 原尺寸取图，再按 `SIZE` / `ANCHOR_TYPE` / `POS` 定位，逻辑在 `render.ts` 的 `buildIcon()`。
- 状态补丁：`getFinalKey()` 先用 `parseStatuses(op.curStatus)` 拆出多状态（`S4|S14`），按顺序取第一个命中的 `STAT_STYLE=S4_1|S14_2` 补丁；不再只支持单状态。
- 字体与切片：`STYLE` 的 `BORDER_COLOR` / `BORDER_SIZE` 渲染为文字下阴影；`FONT_SIZE` 与非拉伸切片按 `GLOBAL.FOR` 与面板宽度比例缩放；`IMG*.SCALE` 显式包含 `0` 时按素材原尺寸平铺（缺省 `SCALE` 仍按拉伸处理）。
- CAND：`TYPE=0/1/3` 画在面板内部（`VIEW_RECT` 坐标生效），`2/4` 画在面板上方。
- LIST：`TYPE=2/3` 画在面板上方，`BACK_STYLE` 作为列表背景，`SCROLL_STYLE` 取颜色画滚动条；单元格坐标归一化到列表容器。
- 图片缓存只随 skin / variant / `assetRevision` 失效，不随文本编辑失效。

### 组件

- `App.vue`：三栏布局、全窗口拖拽导入、冲突弹窗与 toast；`state.ui.left/right` 控制侧栏，窄屏（<1120px）默认收起，<980px 侧栏改为浮层。
- `SkinLibrary.vue`：拖拽区/文件选择、皮肤列表、重命名、删除、双版本导出、存储占用。
- `FileTreePanel.vue`：文件树、筛选、dirty 标记、预览布局切换、单文件恢复/覆盖。
- `ImportConflictDialog.vue`：同名包的覆盖 / 重命名 / 取消。
- `HealthDialog.vue`：皮肤体检结果，按错误/警告/提示分组，点击条目跳到对应文件或按键。
- `AppHeader.vue`：皮肤名、修改数、`修改后 / 原始` 切换、体检入口、导出菜单、侧栏开关。
- `FilePreview.vue`：图片显示全部 `IMG*` 切片框，可高亮跳转目标；列出引用该 png 的 `STYLE*`。
- `SettingsPanel.vue`：状态补丁（多选、优先级）、候选模拟、多选颜色、历史、全部恢复/覆盖、删除皮肤。
- `PreviewStage.vue`：自适应缩放、Ctrl+滚轮缩放、空白处拖拽平移；`Alt+←` 返回上一跳。手机框模拟（`op.deviceFrame`）按所选分辨率 `deviceW × deviceH` 与 `deviceLand` 计算屏幕比例；键盘宽度铺满屏幕，面板高度按工具书面板框架的比例（竖屏约 37%、横屏约 53% 屏高）纵向拉伸，图片随面板拉伸、文字只做等比缩放不变形，分辨率在工具栏弹层里修改。
- `PhonePreview.vue` / `LayerView.vue`：渲染模型与悬停切换；面板内/上的候选栏、列表按模型坐标绝对定位。
- `Inspector.vue`：按 `state.activePath` 分派到专用编辑器或 `FilePreview` / `IniFileEditor`。
- `editors/*`：按键、图标、列表、多键、候选栏；`StyleListEditor` / `OffsetListEditor` 管理 `STYLE*` / `OFFSET*` 列表。
- `FileActionBar.vue`：恢复原始、覆盖原始、复制、下载当前文件。

## 已知限制

- `[INPUT]`、`[HINT]`（冒泡）、`[MORE]` 和候选文字不渲染预览（工具无法可靠推算位置，示例内容会误导）；这些 INI 数据仍可加载、编辑和导出。
- `[SWITCH]` 输入法切换容器未渲染；`[LIST]` 的滚动条只取样式颜色，未还原图片；`BACK_STYLE` 在无 `INNER_RECT` 时仍按整图拉伸（面板背景需要这个行为）。
- 动画和音效未处理。这些数据仍可加载、编辑和导出。
- 候选栏的 `TYPE=2/4` 画在面板上方（`TYPE=4` 忽略 `VIEW_RECT` 的坐标）；`TYPE=2` 仍使用 X 偏移。
- 工具内不能编辑 png/til 等二进制素材，只能只读预览；素材替换需改包后重新导入。
- 修改后保存为 UTF-8（浏览器 `TextEncoder` 不能生成 GBK），原始 Blob 不受影响。
- 浏览器内嵌窗口可能拦截拖拽，保留「选择文件」入口。

## 约定

- 皮肤内容一律通过 Vue 文本插值渲染，禁止 `innerHTML`（皮肤文件可能来自第三方）。
- 包内路径统一 `\` → `/`、去前导 `/`，禁止 `..`；拼接走 `paths.ts` 的 `joinPath`。
- 传给 IndexedDB 的对象必须先用 `toRaw()` 解包，否则 Vue 代理会触发 `DataCloneError`。
- 新增持久化数据时优先写 `working` 变体，不要直接改 `original`；只有「覆盖原始」可以动 original。
- 编辑 INI 时保留字符串类型，不要转 number；渲染层自己转换。
