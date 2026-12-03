# Page Note Agent 安装与审核步骤

浏览器扩展负责标注页面，Page Note MCP负责保存意见和连接本机Codex。两者必须运行在同一台电脑上；单独安装扩展不能执行修复任务。

## 安装前准备

准备 Node.js 20或更新版本、可用的Codex CLI和一个可读写的测试项目。涉及分支/worktree时需要Git。先在终端确认 `node --version` 和 `codex --version` 正常，Codex已按自己的账号或提供商配置完成登录。AI执行会按相应提供商规则消耗额度。

从 [GitHub Releases](https://github.com/joisun/page-note-agent/releases/tag/v0.13.1) 下载 `Source code (zip)` 并解压，在解压后的项目目录执行 `npm ci --omit=dev`，安装本机MCP依赖。本产品入口是 `server/index.js`。

Chrome应用商店审核通过前，可从同一发布页下载 `page-note-agent-0.13.1.zip`，解压到固定目录，然后在 `chrome://extensions/` 开启开发者模式，点击“加载已解压的扩展程序”，选择包含 `manifest.json` 的目录。这个ZIP是扩展，不是MCP源码；两部分需要分别准备。

## 配置 Codex

在Codex的MCP配置中添加以下内容，把示例绝对路径替换成实际解压目录：

```toml
[mcp_servers.page_note_agent_control]
command = "node"
args = ["/absolute/path/page-note-agent/server/index.js"]
startup_timeout_sec = 30

[mcp_servers.page_note_agent_control.env]
PNA_PORT = "7335"
```

重新连接MCP或打开加载该配置的新Codex会话，保持启动它的会话运行。该MCP进程同时提供浏览器连接，不必另行手动运行 `npm start`。插件自动查找默认端口；必要时在偏好设置中填写7335。多个Codex连接复用同一端口的服务。

## 首次使用

1. 安装扩展后打开普通HTTP/HTTPS开发页面，点击Page Note图标。
2. 底部连接点应变绿。点击加号，填写项目名。
3. 新建方式填写测试项目目录；继承方式只填来源session-id；共用方式填写一个或多个已有session-id。共用任务进入原会话队列，需原会话可消费队列。
4. 选择项目，点击“标注页面”，选中元素并填写意见。也可点击“图片意见”粘贴图片，或触发截图圈画。
5. 提交后在标注列表查看进度。agent提问时在对应note回复；完成后显示结果与历史。并行worker默认共用项目选定的目录和分支，应避免同时要求它们修改同一处代码。

如果页面标注栏被关闭，可在插件重新点击“标注页面”。默认标注快捷键为Alt/Option+Shift+P，截图为Alt/Option+Shift+S；冲突时到Chrome扩展快捷键设置重新分配。

## 审核验证场景

使用一个自建的HTML测试页面与Git测试目录，避免生产数据。安装MCP后创建单worker测试项目，在页面按钮上标注“将按钮文字改为保存”，验证：意见入队、Codex修改测试文件、页面展示回复和完成状态。再提交一条需要提问的意见，核对问答历史可展开。

截图验证：启动截图，画矩形、添加文字、完成并提交；核对note中出现图片和说明。项目切换、偏好色和列表筛选可在无AI执行时验证。

审核不需要Page Note账户。完整AI修复需要审核者自己的Codex可用环境；当前尚未提供专用审核账号或远程测试服务。若后台要求补充可用的受限访问凭据，应据真实提供方式补充，不能虚构凭据或完成结果。

## 本地数据

MCP默认把项目和标注保存在 `~/.config/page-note-agent/`。卸载浏览器扩展不会清除这部分数据；安装商店版也不会修改其中已有的项目和原生会话。商店版与未打包版的扩展ID不同，需要在新popup重新选中已有项目，浏览器偏好可能需要重设。
