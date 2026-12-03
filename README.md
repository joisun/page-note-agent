# Page Note Agent

在网页中标注问题、截图圈画，把意见排入你选择的本机 Codex 会话，在页面继续问答并查看处理结果。

## 使用

需要 Chrome、Node.js 20+、可用的 Codex CLI。扩展与本机 Page Note MCP 配套运行，AI 服务额度由你的 Codex 提供商计算。

1. 从 [Releases](https://github.com/joisun/page-note-agent/releases) 下载扩展和 MCP 安装文件。
2. 按[安装说明](docs/install.md)配置 Codex，让 MCP 随会话启动。
3. 打开开发页面，在扩展中创建项目，选择新建、继承或共用已有会话，开始标注。

扩展0.13.1，MCP0.13.0。Chrome应用商店链接在审核通过后补充；ZIP可通过Chrome开发者模式解压加载。

## 功能

- 元素、多元素和页面意见，附带可获得的组件与源码线索。
- 截图、图片粘贴、画笔、箭头、形状和文字标记。
- 独立项目、会话复用、并行任务分发和可选会话同步。
- 页面问答与可展开历史，面板拖动/调宽，全局荧光主题。

## 从源码运行

```sh
npm ci
npm run typecheck
npm run build
node scripts/package-extension.mjs
```

安装包输出到 `.artifacts/release-<version>/`。将其中 `extension/` 作为未打包扩展加载，然后按安装说明配置本项目的 `server/index.js`。`npm run dev:popup` 提供本地界面预览；预览使用示例数据，不连接真实会话。

## 数据与许可

[隐私说明](docs/privacy.md)解释页面内容、截图、本机存储及Codex处理方式。项目和图片默认保存在本机 `~/.config/page-note-agent/`，卸载扩展不会删除这些文件或Codex历史。

本项目基于 [PinPoint](https://github.com/gowtham012/PinPoint) 的 MIT 代码改造，保留原始[许可证](https://github.com/joisun/page-note-agent/blob/main/LICENSE)。Popup及页面面板使用shadcn/ui，截图标记使用Drauu；所用第三方许可随发布包提供。

问题和建议请提交到 [Issues](https://github.com/joisun/page-note-agent/issues)。
