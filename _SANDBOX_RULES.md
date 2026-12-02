# 沙盒规则（强制）

本项目所有操作**只允许**在 `F:\Codex项目\OMNIAILAB画布\OmniAiLab-Studio-main` 内进行。
禁止写入该目录之外的任何位置（包括 `%TEMP%`、`%LOCALAPPDATA%`、`C:\Users\...\.workbuddy`、工作区上一级）。

## 固定路径约定

| 用途 | 路径 |
| --- | --- |
| Bun 运行时 | `_sandbox\bin\bun.exe` |
| Bun 安装/缓存目录 | `_sandbox\bun\`（环境变量 `BUN_INSTALL`） |
| Node 工具依赖 | `_sandbox\node\node_modules\` |
| Chromium 浏览器 | `_sandbox\browsers\chromium-1228\chrome-win64\chrome.exe` |
| 截图 / 临时产物 | `_sandbox\tmp\` |
| 项目记忆 | `.workbuddy\memory\` |

## 使用方式

```bash
# 运行 bun（务必带 BUN_INSTALL 指向沙盒）
cd "F:/Codex项目/OMNIAILAB画布/OmniAiLab-Studio-main"
BUN_INSTALL="F:/Codex项目/OMNIAILAB画布/OmniAiLab-Studio-main/_sandbox/bun" \
  "_sandbox/bin/bun.exe" install --registry https://registry.npmmirror.com

# 截图
cd "_sandbox/node"
"../../_sandbox/node/../node/node.exe"  # 使用系统 node 解释器（只读执行，非写入）
node shot.js "_sandbox/tmp" "http://localhost:5173/#/home"
```

注意：`_sandbox` 已加入 `.gitignore`，不参与版本管理。
