# Architecture and trust boundaries

JarvisMVP is a single-user Windows desktop application. It deliberately separates privileged desktop
operations, an unprivileged renderer, and the local data/API process.

```mermaid
flowchart LR
    U["User"] --> R["React renderer\nElectron sandbox"]
    R -->|"narrow preload API"| P["Electron main process"]
    R -->|"HTTP + per-launch token"| B["FastAPI\n127.0.0.1:8765"]
    P -->|"spawn + token + data path"| B
    P --> W["Windows APIs\nmetrics, tray, autostart"]
    B --> D[("SQLite + screenshots")]
    B --> S["soul.md"]
    B --> O["Ollama\nlocalhost:11434"]
    B -. "streaming HTTPS" .-> C["OpenAI-compatible APIs\nGPT, Moonshot, DeepSeek, Qwen, custom"]
    B -. "streaming HTTPS" .-> A["Anthropic Messages API\nClaude"]
    B -. "HTTPS / RSS" .-> X["IPWho, Open-Meteo, news feeds"]
```

## Process boundary

### React renderer

The renderer displays the HUD and requests application data. It runs with `contextIsolation`, sandboxing,
web security, and no Node integration. The preload exposes a small `window.jarvis` API instead of raw
Electron or Node objects. A Content Security Policy limits script and connection sources.

The renderer is untrusted from the main process's perspective. Privileged IPC handlers validate that
the sender belongs to the packaged local file or the configured Vite development origin, and they
validate payloads before acting.

### Electron main process

The main process owns windows, the tray, autostart, safe external links, system metrics, backend
lifecycle, and the per-launch API token. It denies unexpected navigations, window creation, and
permission requests. External news URLs are restricted to HTTP(S) and opened by the operating system.

At launch, Electron starts the backend from the development or packaged backend directory and passes:

- `JARVIS_API_TOKEN`: a random token held only for that application launch;
- `JARVIS_DB_DIR`: `<Electron userData>\data`.

### FastAPI backend

The backend listens only on `127.0.0.1:8765`. When Electron supplies a token, every endpoint except
`GET /health` and CORS preflight requires `X-Jarvis-Token`. Allowed browser origins are limited to the
local Vite development origins. Running the backend directly without `JARVIS_API_TOKEN` is a convenience
for local development, not a network deployment mode.

The backend owns validation, SQLite transactions, screenshot capture, model/provider selection,
scheduled work, soul revisions, logs, reports, and knowledge records. The settings API returns only
whether an external API Key exists; it never returns the stored value. The renderer receives normalized
newline-delimited streaming events and never sees provider credentials or provider-native event shapes.
Model discovery is an explicit user action. The renderer sends a newly entered Key only to the authenticated
localhost backend; an existing stored Key is never echoed. The backend requests the configured provider's
model-list endpoint without sending chat content and returns only normalized provider, source, model IDs,
and a warning when a built-in catalog is required.

## Data boundary

Electron mode stores the database and screenshots beneath `<Electron userData>\data`. A common Windows
location is `%APPDATA%\JarvisMVP\data`, but callers must not assume that path. Direct backend runs resolve
storage in this order:

1. `JARVIS_DB_DIR`;
2. `%LOCALAPPDATA%\JarvisMVP\data`;
3. `%APPDATA%\JarvisMVP\data`;
4. `~/JarvisMVP/data`.

The data directory contains `jarvis.db` and `screenshots\*.png`. SQLite contains chat messages, memory
facts, persona dimensions, settings (including an optional external API Key), screenshot metadata/summaries,
operational events, reports, knowledge records, and soul revision/evolution state.

`soul.md` is intentionally separate and resolves to `%APPDATA%\JarvisMVP\soul.md` (or
`~/AppData/Roaming/JarvisMVP/soul.md` when `APPDATA` is unavailable). It contains stable identity text
and evolving context. Revisions and integrity hashes live in SQLite. None of these files is encrypted by
JarvisMVP; Windows account and disk protections remain part of the security model.

## Screenshot privacy boundary

Scheduled capture is opt-in and defaults to disabled. Enabling it records the primary display, active
window title, executable path/name, local PNG, and Ollama-generated summary at the configured interval.
The scheduler stops future captures immediately when disabled. Manual capture remains available and has
the same data effects. Disabling capture does not erase existing files or database rows.

Screenshot images are sent to the configured local Ollama endpoint for vision analysis. JarvisMVP does
not send screenshot images to external conversation APIs or the live-data providers. Screenshot
summaries are excluded from ordinary chat by default and are attached only when explicitly requested.

## Network providers and failure behavior

| Provider | Purpose | Trigger | Failure behavior |
| --- | --- | --- | --- |
| Ollama (`localhost:11434`) | Selected local text chat; local vision | Explicit local selection or screenshot action | Error surfaced; never selected as a silent fallback |
| OpenAI-compatible Chat Completions | Default external text route for GPT, Moonshot, DeepSeek, Qwen, and compatible services | Explicit external selection with URL, model, and Key | Incremental text or an explicit provider error; no local fallback |
| Anthropic Messages | Native Claude text route | Explicit Anthropic selection with URL, model, and Key | Incremental text or an explicit provider error; no local fallback |
| External model listing | Populate the searchable settings list | User clicks “检测模型” after entering URL and Key | API model IDs, an explicit provider error, or a labeled built-in catalog when listing is unsupported |
| IPWho | Approximate IP geolocation | Weather view | Cached last-good data or an unavailable state |
| Open-Meteo | Current weather | Weather view | Cached last-good data or an unavailable state |
| RSS publishers | News | News view | Partial results, cached data, or an unavailable state |

The main UI can launch without these providers, but provider-backed panels and AI responses show
degraded/unavailable states. Local storage remains the default data boundary, while new installations
default to the external conversation route and require the user to configure credentials before chatting.

## Build boundary

The repository tracks source and lock files, never a development virtual environment or installer.
`scripts/prepare-backend.ps1` rebuilds `build/backend` from `backend/app` and the exact runtime lock.
`scripts/verify-package-inputs.cjs` rejects tests, caches, databases, screenshots, VCS data, and scratch
directories before electron-builder can consume the staging tree.

The current release target is Windows with Node.js 24 and Python 3.12. The build is reproducible from
the declared locks but is not a cross-platform or code-signed distribution pipeline.
