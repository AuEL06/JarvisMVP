# Contributing to JarvisMVP

Thanks for helping improve the project. JarvisMVP currently targets Windows and accepts focused,
reviewable changes that preserve its local-first trust boundary and existing HUD language.

## Development setup

Install Node.js 24, npm 11, Python 3.12, and Ollama, then run from PowerShell:

```powershell
npm ci
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install --disable-pip-version-check --require-hashes --no-deps -r backend\requirements-dev.lock.txt
Copy-Item .env.example .env
```

Start the complete desktop application with `npm run electron:dev`. For split development, run
`backend\start-backend.bat` and `npm run dev` in separate terminals.

## Before submitting a change

Run the complete local gate:

```powershell
npm run check
npm audit --audit-level=high
backend\.venv\Scripts\python.exe -m pip_audit --strict --disable-pip --no-deps -r backend\requirements-dev.lock.txt
npm run package:backend
npm run verify:package-inputs
```

Changes to dependencies must update the matching lock file. Regenerate Python locks with Python 3.12:

```powershell
backend\.venv\Scripts\python.exe -m piptools compile --generate-hashes backend\requirements.txt --output-file backend\requirements.lock.txt
backend\.venv\Scripts\python.exe -m piptools compile --allow-unsafe --generate-hashes backend\requirements-dev.txt --output-file backend\requirements-dev.lock.txt
```

## Pull request expectations

- Explain the user-facing change, security/privacy impact, and verification performed.
- Add or update tests for behavioral changes; do not weaken existing assertions to make a change pass.
- Keep the FastAPI service on loopback and preserve Electron's token, IPC, CSP, and navigation controls.
- Treat screenshot capture, logs, chat history, identity/profile data, and provider credentials as sensitive.
- Keep generated folders and local state out of commits: `.env`, `node_modules`, virtual environments,
  `build`, `dist`, `release`, caches, databases, logs, and screenshots must remain untracked.
- Use repository-relative paths and UTF-8 without a byte-order mark.
- Do not include private screenshots, real API keys, personal chat data, or machine-specific paths in
  fixtures, documentation, or screenshots.

Small pull requests with one clear purpose are easier to review. If a proposal changes the supported
platform, persistence format, data-provider policy, or product identity, open an Issue first.
