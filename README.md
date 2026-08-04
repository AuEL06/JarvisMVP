# JarvisMVP

[![CI](https://github.com/AuEL06/JarvisMVP/actions/workflows/ci.yml/badge.svg)](https://github.com/AuEL06/JarvisMVP/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-0078D4.svg)](#环境要求)

一个注重隐私边界的 Windows 桌面 AI 助手作品：Electron 管理桌面窗口与系统能力，React
呈现仪表盘，FastAPI 负责本地记忆、人格、屏幕理解和数据服务。

> **English summary:** JarvisMVP is a Windows-first desktop AI assistant built with Electron,
> React, FastAPI, SQLite, selectable external model APIs, and Ollama. It combines a cinematic HUD
> with streaming chat, local memory, optional screen understanding, live data panels, and a hardened
> localhost trust boundary.

![JarvisMVP 主界面](docs/screenshots/overview.png)

## 项目亮点

- 多窗口桌面体验：主 HUD、悬浮球、聊天、设置、人格画像和实时 Dashboard。
- 可切换 AI：对话默认使用可配置的外部 API，也可明确切换到本地 Ollama；两条链路均增量显示回复。
- 通用外部协议：支持 OpenAI-compatible Chat Completions（GPT、Moonshot、DeepSeek、通义等）和 Anthropic Messages（Claude）。
- 模型自动发现：填写 API 地址与 Key 后点击“检测模型”，识别提供方并加载可搜索、可滚动的完整模型选择列表，同时保留手动模型 ID。
- 长期上下文：聊天、记忆事实、人格维度、日报、知识条目和可回滚的 `soul.md` 版本均在本地保存。
- 实时信息：展示 Windows 系统指标、IP 自动定位天气和国内/国际 RSS 新闻。
- 可审计边界：FastAPI 只监听 `127.0.0.1`；Electron 每次启动生成临时 API 令牌；IPC、导航和外链均经过校验。
- 隐私优先：**定时屏幕截图默认关闭**，只有在设置中明确启用后才会后台采集。
- 可重复构建：Node 与 Python 版本已声明，npm 与 pip 均使用锁文件，打包只接收经过验证的后端暂存目录。

## 环境要求

本仓库定位为可审阅、可构建的源码作品，不提供无需运行时的独立二进制承诺。

- Windows 10/11 x64
- Node.js 24 与 npm 11（见 `.nvmrc` 和 `package.json#engines`）
- Python 3.12（建议使用 Windows Python Launcher `py`）
- 使用本地对话或屏幕理解时需要 [Ollama](https://ollama.com/) 与相应模型：

  ```powershell
  ollama pull qwen3-vl:8b-instruct
  ollama pull qwen2.5:7b
  ```

新安装默认选择外部 API；首次对话前需在设置中填写协议、API 地址和 Key，再点击“检测模型”选择模型（也可手动填写模型 ID）。外部 API
不可用时应用会显示明确错误，不会静默改用本机模型。用户也可以在设置中明确切换到 Ollama。

## 快速开始

在 PowerShell 中克隆并进入仓库，然后安装精确锁定的依赖：

```powershell
git clone https://github.com/AuEL06/JarvisMVP.git
Set-Location JarvisMVP

npm ci
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --disable-pip-version-check --require-hashes --no-deps -r backend\requirements-dev.lock.txt
Copy-Item .env.example .env
```

启动完整 Electron 应用：

```powershell
npm run electron:dev
```

Electron 会自动启动本地 FastAPI 后端。也可以分别调试前后端：

```powershell
# 终端 1
backend\start-backend.bat

# 终端 2
npm run dev
```

快捷脚本 `start-jarvis.bat` 和 `start-jarvis.vbs` 会从脚本所在目录启动已安装依赖的应用，
不依赖作者机器路径。

## 配置

`.env.example` 只包含非敏感的渲染器 API 地址。不要把 API Key 写入 `.env` 或提交到 Git。
外部 API Key 可在应用设置中输入，也可在单独启动后端前临时设置环境变量：

```powershell
$env:JARVIS_EXTERNAL_API_KEY = Read-Host "External API Key"
backend\start-backend.bat
```

使用官方 OpenAI 或 Anthropic 地址时，也分别支持 `OPENAI_API_KEY` 和 `ANTHROPIC_API_KEY`。
设置页将本地文本模型和本地视觉模型分开保存，避免把较慢的视觉模型误用于日常对话。

“检测模型”只向用户填写的地址请求模型目录，不发送对话内容，也不会逐个调用模型。优先显示
API 实际公开的模型；明确不支持模型目录的已知厂家会显示内置目录并标注提示。列表不验证余额、
套餐或逐模型权限，实际可调用性和计费状态仍以提供方账户及调用结果为准。

应用不会通过设置 API 回显已保存的 Key，但 Key、聊天记录、截图和其他本地数据仍应被视为敏感数据。

## 隐私与网络行为

| 行为 | 默认状态 | 数据去向 |
| --- | --- | --- |
| 定时屏幕截图 | 关闭，需在设置中主动开启 | PNG、窗口标题和进程信息保存在本地用户数据目录 |
| 手动截图 | 用户主动触发时执行 | 与定时截图相同，并交给本机 Ollama 视觉模型 |
| 外部 API 对话 | 默认选择，配置后启用 | 用户填写的 OpenAI-compatible 或 Anthropic API 地址 |
| 外部模型检测 | 用户点击“检测模型” | Key 仅作为认证信息发送到用户填写的 API 地址，不发送聊天内容 |
| 本地对话 | 用户在设置中明确选择 | `http://localhost:11434`，不自动承接外部 API 错误 |
| 本地视觉 | 手动/定时截图需要 | `http://localhost:11434`，截图不会随对话发送到外部 API |
| 天气 | 打开相关界面时请求 | IPWho 用于定位，Open-Meteo 用于天气数据 |
| 新闻 | 打开相关界面时请求 | 中国新闻网、36氪、新华网和 China Daily 的 RSS 源 |

Electron 模式把数据库目录设置为 Electron 的 `userData\data`。常见 Windows 安装下位于
`%APPDATA%\JarvisMVP\data`，但实际路径由 Electron 决定。直接运行后端时可通过
`JARVIS_DB_DIR` 覆盖；否则依次使用 `%LOCALAPPDATA%`、`%APPDATA%` 和用户目录回退。

屏幕截图位于数据目录的 `screenshots` 子目录。关闭定时截图会立即停止后续后台任务，但不会
自动删除历史图片；删除数据前请先退出应用并自行备份。更完整的边界说明见
[架构文档](docs/architecture.md)。

## 质量检查

```powershell
# 构建、静态检查、前端测试、Electron 单元/GUI 冒烟测试和后端测试
npm run check

# 依赖漏洞审计
npm audit --audit-level=high
backend\.venv\Scripts\python.exe -m pip_audit --strict --disable-pip --no-deps -r backend\requirements-dev.lock.txt

# 验证打包输入（会重建 build/backend）
npm run package:backend
npm run verify:package-inputs
```

GitHub Actions 在 `windows-latest` 上执行同一组确定性检查。后端测试入口受 `pytest.ini`
约束，只收集 `backend/tests` 中的第一方测试。

## 构建安装包

`build-exe.bat` 会先运行 `npm ci`，再通过 `npm run dist` 构建前端、按 Python 运行锁创建
干净的 `build/backend`，最后调用 electron-builder：

```powershell
build-exe.bat
```

输出写入被 Git 忽略的 `release/`。当前方案将 Python 3.12 虚拟环境作为 Windows 构建输入，
适合源码作品的本机构建与演示；它不是跨平台发行方案，也未包含代码签名、自动更新或安装器发布流水线。

## 项目结构

```text
JarvisMVP/
├── .github/              CI 与依赖更新配置
├── backend/              FastAPI、SQLite、Ollama 与第三方数据适配
│   ├── app/              运行时代码
│   ├── tests/            后端测试
│   └── requirements*.txt 直接依赖与精确锁
├── docs/                 架构与作品截图
├── electron/             主进程、preload、IPC 与系统指标采集
├── scripts/              测试发现和打包输入准备/验证
└── src/                  React + TypeScript 渲染器
```

## 已知限制

- 仅支持 Windows；系统指标与截图实现依赖 Windows API/PowerShell。
- 应用面向单机单用户，不应把 FastAPI 端口暴露到局域网或公网。
- Ollama 模型需要单独下载，并会占用显著磁盘、内存和 GPU/CPU 资源。
- 天气定位依赖公网 IP，可能不精确；RSS 来源可能限流、变更或暂时不可用。
- 本地数据库和外部 API Key 未提供操作系统级加密；应依赖 Windows 账户与磁盘保护。
- OpenAI-compatible 服务的兼容程度并不完全一致；需要使用支持流式 Chat Completions 的地址和模型。
- 部分兼容服务不提供标准模型目录；应用会明确提示并保留手动模型 ID，内置厂家目录可能晚于提供方更新。
- 自动进化、视觉总结和生成日报的质量取决于所选模型，不应视为事实保证。

## 贡献与安全

提交改进前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请按
[SECURITY.md](SECURITY.md) 私下报告，不要在公开 Issue 中粘贴 Key、聊天记录、数据库或截图。

## 免责声明

本项目是 AuEL 创建的非官方同人/学习作品，仅用于技术展示。项目未获得 Marvel Entertainment、
The Walt Disney Company 或其关联方的授权、认可或赞助，也与这些实体不存在隶属关系。
“JARVIS”及相关角色、名称和商标归其各自权利人所有。

## License

[MIT License](LICENSE) © 2026 AuEL
