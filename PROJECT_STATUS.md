# JarvisMVP 项目状态

最后更新：2026-08-02

目标版本：0.1.0

维护者：AuEL

## 当前定位

JarvisMVP 是面向 Windows 的桌面 AI 助手源码作品，技术栈为 Electron、React、TypeScript、
FastAPI、SQLite 和 Ollama。公开仓库用于展示架构、交互设计、安全边界、测试与可重复构建；
当前不承诺跨平台支持、代码签名、自动更新或无需 Python 运行时的独立发行。

## 已实现

- 主 HUD、系统指标、悬浮球、聊天、设置、人格画像和 Dashboard 多窗口体验。
- 默认外部 API 与可选本地 Ollama 对话切换；支持 OpenAI-compatible、Anthropic Claude 和增量流式回复。
- 外部流统一按 UTF-8 与 SSE 事件边界解析；推理模型等待首个正式文本时会显示已连接状态。
- 本地文本模型与视觉模型独立配置；提供方失败会明确显示，不进行静默回退。
- 外部 API 支持手动“检测模型”：识别提供方、读取模型目录并提供可搜索选择，仍允许手动模型 ID。
- SQLite 聊天记录、记忆、人格、设置、日报、知识库、操作日志和演化状态。
- `soul.md` 编辑、版本历史、差异、恢复与后台演化流程。
- IP 自动定位天气、Open-Meteo 天气和多来源 RSS 新闻，带缓存与失败状态。
- 选择性手动/定时截图与本地视觉总结；定时截图默认关闭。
- Electron 托盘、开机自启、安全外链和 Windows 系统指标采集。
- 每次启动的本地 API 令牌、受限 CORS、IPC 发送者检查、导航限制与 CSP。
- npm/pip 精确锁、干净后端打包暂存、GitHub Actions 和 Dependabot 配置。

## 发布门槛

合并到默认分支前必须通过：

```powershell
npm run check
npm audit --audit-level=high
backend\.venv\Scripts\python.exe -m pip_audit --strict --disable-pip --no-deps -r backend\requirements-dev.lock.txt
npm run package:backend
npm run verify:package-inputs
```

依赖安装、开发启动和打包步骤以 [README.md](README.md) 为准；进程、数据和网络边界以
[docs/architecture.md](docs/architecture.md) 为准。

## 已知限制

- Windows 专用；截图、指标与脚本依赖 Windows API、PowerShell 和批处理环境。
- Ollama 模型需自行下载，并可能占用大量磁盘、内存和计算资源。
- 天气、新闻和所选外部模型 API 依赖第三方网络与其可用性。
- 本地数据库、截图、`soul.md` 和 Provider Key 未由应用做静态加密。
- FastAPI 仅设计为本机 loopback 服务，不能作为多用户或公网服务部署。
- AI 生成内容、人格演化和视觉判断可能不准确，需要用户复核。

## 后续方向

- 评估 Python 后端冻结方案与代码签名后，再决定是否发布独立安装器。
- 为本地数据提供明确的导出、备份和安全清理流程。
- 增加无障碍与多分辨率 UI 验证，并持续扩展安全/隐私回归测试。

## 品牌声明

本项目是 AuEL 创建的非官方同人/学习作品，未获 Marvel Entertainment、The Walt Disney
Company 或其关联方授权、认可或赞助。“JARVIS”及相关名称和商标归各自权利人所有。
