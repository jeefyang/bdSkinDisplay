# bdSkinDisplay

百度手机输入法皮肤（`.bds`）的可视化改造工具，使用 Vite + Vue 3 + TypeScript。

最初是为了制作**左手布局皮肤**：官方模板按右手习惯排布，这里可以直接预览按键、候选栏和图标，修改 INI 里的坐标、样式与状态补丁，再导出打包。

## 开发

需要 Node.js 20.19+ 或 22.12+。

```powershell
npm install
npm run dev
```

打开 http://127.0.0.1:5173 。皮肤数据在 `public/` 下，Vite 会把它们作为静态资源直接提供。

## 构建

```powershell
npm run typecheck
npm run build
npm run preview
```

## 打包 .bds

`.bds` 本质是 zip。把导出的皮肤目录（或整个文件夹）压成 `.bds`：

```powershell
node compareBDS.js <源文件夹路径> <输出文件路径>
```

输出路径没有后缀时会自动补 `.bds`；目标已存在时自动改名为 `name (1).bds`。也可以用 `npm run pack -- <源文件夹> <输出文件>`。

## 使用流程

1. 在左侧「皮肤文件」里选择基础文件夹（例如 `20251217` 或 `20260515/左-...`），点「加载」。
2. 在预览里点击按键或图标，右侧检查器会显示对应字段。
3. 修改会立即写入浏览器缓存并刷新预览，不会直接改磁盘文件。
4. 用「导出修改文件 ZIP」或单个文件的「下载」拿到改好的 INI/CND/POP/CSS。
5. 替换回皮肤目录后，用 `compareBDS.js` 重新打包。

> 导出只包含文本文件，不包含 png/til 素材；素材请保持原样。
