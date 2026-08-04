const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = globalThis.__jarvisVitestTest || require('node:test')

const repoRoot = path.resolve(__dirname, '..')
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name)
    return entry.isDirectory() ? walk(absolutePath) : [absolutePath]
  })
}

test('public package metadata and license match the approved release identity', () => {
  const packageJson = JSON.parse(read('package.json'))
  assert.equal(packageJson.version, '0.1.0')
  assert.equal(packageJson.author, 'AuEL')
  assert.equal(packageJson.license, 'MIT')
  assert.deepEqual(packageJson.repository, {
    type: 'git',
    url: 'git+https://github.com/AuEL06/JarvisMVP.git',
  })
  assert.equal(packageJson.homepage, 'https://github.com/AuEL06/JarvisMVP#readme')
  assert.equal(packageJson.bugs.url, 'https://github.com/AuEL06/JarvisMVP/issues')

  const license = read('LICENSE')
  assert.match(license, /^MIT License\r?\n/)
  assert.match(license, /Copyright \(c\) 2026 AuEL/)
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS"/)
})

test('README setup, privacy, provider, and limitation claims match repository contracts', () => {
  const readme = read('README.md')
  const packageJson = JSON.parse(read('package.json'))
  const settings = read('backend/app/services/settings.py')
  const database = read('backend/app/database.py')
  const electronMain = read('electron/main.cjs')
  const backendMain = read('backend/app/main.py')
  const liveData = read('backend/app/services/live_data.py')
  const llmClient = read('backend/app/services/llm_client.py')

  for (const script of ['electron:dev', 'check', 'package:backend', 'verify:package-inputs']) {
    assert.ok(packageJson.scripts[script], `README command has no package script: ${script}`)
    assert.match(readme, new RegExp(`npm run ${script.replace(':', '\\:')}`))
  }
  assert.match(readme, /npm ci/)
  assert.match(readme, /--require-hashes --no-deps -r backend\\requirements-dev\.lock\.txt/)
  assert.match(readme, /定时屏幕截图默认关闭/)
  assert.match(settings, /"screenshot_enabled": "false"/)
  assert.match(readme, /JARVIS_DB_DIR/)
  assert.match(database, /os\.environ\.get\("JARVIS_DB_DIR"\)/)
  assert.match(electronMain, /JARVIS_DB_DIR:\s*path\.join\(app\.getPath\('userData'\), 'data'\)/)
  assert.match(electronMain, /'--host', '127\.0\.0\.1'/)
  assert.match(settings, /"chat_provider": "external"/)
  assert.match(settings, /"external_api_protocol": "openai"/)
  assert.match(llmClient, /ExternalProtocol = Literal\["openai", "anthropic"\]/)
  assert.match(llmClient, /"stream": True/)
  assert.match(backendMain, /@app\.post\("\/chat\/stream"\)/)
  assert.match(backendMain, /@app\.post\("\/api\/models\/discover"/)
  assert.doesNotMatch(backendMain, /provider\.fallback|fell back to Ollama/)
  assert.match(readme, /OpenAI-compatible/)
  assert.match(readme, /Anthropic Messages/)
  assert.match(readme, /检测模型/)
  assert.match(readme, /不会静默改用本机模型/)
  assert.match(liveData, /https:\/\/ipwho\.is/)
  assert.match(liveData, /https:\/\/api\.open-meteo\.com/)
  assert.match(readme, /不是跨平台发行方案/)
  assert.match(readme, /未提供操作系统级加密/)
  assert.match(readme, /Marvel Entertainment/)
  assert.match(readme, /The Walt Disney Company/)
})

test('community and architecture documents cover the public support boundaries', () => {
  const contributing = read('CONTRIBUTING.md')
  const security = read('SECURITY.md')
  const architecture = read('docs/architecture.md')
  const status = read('PROJECT_STATUS.md')

  assert.match(contributing, /npm run check/)
  assert.match(contributing, /npm audit --audit-level=high/)
  assert.match(contributing, /pip_audit --strict/)
  assert.match(contributing, /npm run verify:package-inputs/)
  assert.match(security, /Security → Report a vulnerability/)
  assert.match(security, /127\.0\.0\.1/)
  assert.match(security, /API keys, authentication tokens/)
  for (const boundary of ['React renderer', 'Electron main process', 'FastAPI backend', 'Data boundary', 'Screenshot privacy boundary', 'Network providers', 'Build boundary']) {
    assert.match(architecture, new RegExp(boundary))
  }
  assert.match(architecture, /JARVIS_API_TOKEN/)
  assert.match(architecture, /JARVIS_DB_DIR/)
  assert.match(architecture, /Scheduled capture is opt-in and defaults to disabled/)
  assert.match(status, /目标版本：0\.1\.0/)
  assert.match(status, /维护者：AuEL/)
  assert.match(status, /品牌声明/)
})

test('Windows CI and Dependabot run the deterministic release gates', () => {
  const workflow = read('.github/workflows/ci.yml')
  const dependabot = read('.github/dependabot.yml')
  const packageJson = JSON.parse(read('package.json'))

  assert.match(workflow, /runs-on: windows-latest/)
  for (const action of ['actions/checkout@v6', 'actions/setup-node@v6', 'actions/setup-python@v6']) {
    assert.match(workflow, new RegExp(`uses: ${action.replace('/', '\\/')}`))
  }
  for (const command of [
    'npm ci',
    'npm run build',
    'npm run lint',
    'npm test -- --run',
    'npm run test:electron',
    'npm run test:backend',
    'npm audit --audit-level=high',
    'pip_audit --strict',
    'npm run package:backend',
    'npm run verify:package-inputs',
  ]) {
    assert.ok(workflow.includes(command), `CI is missing: ${command}`)
  }
  assert.match(workflow, /--require-hashes --no-deps -r backend\\requirements-dev\.lock\.txt/)
  assert.ok(packageJson.scripts['test:electron'].includes('electron/smoke-test.cjs'))
  assert.ok(packageJson.scripts['test:electron'].includes('electron/boot-smoke.test.cjs'))
  assert.match(dependabot, /package-ecosystem: npm/)
  assert.match(dependabot, /package-ecosystem: pip/)
  assert.equal((dependabot.match(/interval: weekly/g) || []).length, 2)
})

test('launch and build helpers resolve paths from the repository', () => {
  const build = read('build-exe.bat')
  const startBatch = read('start-jarvis.bat')
  const startVbs = read('start-jarvis.vbs')
  const backendStart = read('backend/start-backend.bat')

  assert.match(build, /pushd "%~dp0"/)
  assert.match(build, /call npm ci/)
  assert.match(build, /call npm run dist/)
  assert.match(startBatch, /set "REPOSITORY_ROOT=%~dp0"/)
  assert.match(startBatch, /node_modules\\electron\\dist\\electron\.exe/)
  assert.match(startVbs, /WScript\.ScriptFullName/)
  assert.match(startVbs, /node_modules\\electron\\dist\\electron\.exe/)
  assert.match(backendStart, /pushd "%~dp0"/)
  assert.doesNotMatch([build, startBatch, startVbs, backendStart].join('\n'), /[A-Za-z]:[\\/]Users[\\/]/i)
})

test('all local Markdown links resolve', () => {
  const markdownFiles = [
    ...fs.readdirSync(repoRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => path.join(repoRoot, entry.name)),
    ...walk(path.join(repoRoot, 'docs')).filter((file) => file.endsWith('.md')),
  ]

  for (const markdownFile of markdownFiles) {
    const markdown = fs.readFileSync(markdownFile, 'utf8')
    for (const match of markdown.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
      let target = match[1].trim().replace(/^<|>$/g, '')
      if (/^(?:https?:|mailto:|#)/i.test(target)) continue
      target = decodeURIComponent(target.split('#')[0])
      const resolved = path.resolve(path.dirname(markdownFile), target)
      assert.ok(fs.existsSync(resolved), `${path.relative(repoRoot, markdownFile)} links to missing ${target}`)
    }
  }
})

test('portfolio screenshot is a genuine, sanitized-format 16:9 PNG asset', () => {
  const screenshot = fs.readFileSync(path.join(repoRoot, 'docs/screenshots/overview.png'))
  assert.deepEqual([...screenshot.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  const width = screenshot.readUInt32BE(16)
  const height = screenshot.readUInt32BE(20)
  assert.ok(width >= 1280 && height >= 720, `screenshot is only ${width}x${height}`)
  assert.equal(width * 9, height * 16, `screenshot is not 16:9: ${width}x${height}`)
})

test('obsolete probes and duplicate source tree are absent', () => {
  for (const relativePath of ['@', '.write-test', 'copy-test-ok.txt', 'fix_imports.py']) {
    assert.equal(fs.existsSync(path.join(repoRoot, relativePath)), false, `${relativePath} still exists`)
  }
})

test('public production text has no author-machine paths, stale demo claims, secrets, or placeholders', () => {
  const roots = ['backend/app', 'docs', 'electron', 'scripts', 'src']
  const rootFiles = [
    '.env.example', '.github/dependabot.yml', '.github/workflows/ci.yml',
    'CONTRIBUTING.md', 'PROJECT_STATUS.md', 'README.md', 'SECURITY.md',
    'build-exe.bat', 'index.html', 'package.json', 'start-jarvis.bat', 'start-jarvis.vbs',
  ].map((file) => path.join(repoRoot, file))
  const textExtensions = new Set(['.bat', '.cjs', '.css', '.html', '.js', '.json', '.md', '.ps1', '.py', '.ts', '.tsx', '.vbs', '.yml', '.yaml'])
  const productionFiles = roots.flatMap((root) => walk(path.join(repoRoot, root)))
    .filter((file) => textExtensions.has(path.extname(file).toLowerCase()))
    .filter((file) => !/\.test\.[^.]+$/i.test(file) && !file.includes(`${path.sep}__pycache__${path.sep}`))
  const patterns = [
    { name: 'absolute user path', regex: /[A-Za-z]:[\\/]Users[\\/]/i },
    { name: 'old D-drive path', regex: /\bD:[\\/]/i },
    { name: 'author machine name', regex: /\bAdministrator\b/i },
    { name: 'Codex workspace path', regex: /Documents[\\/]Codex/i },
    { name: 'stale demo-data claim', regex: /(?:demo|mock|sample) data|演示数据|模拟数据|假数据/i },
    { name: 'unfinished placeholder', regex: /\b(?:TODO|FIXME|TBD|CHANGE_ME)\b|your_key_here|YOUR_API_KEY/i },
    { name: 'private key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { name: 'GitHub token', regex: /(?:ghp_|github_pat_)[A-Za-z0-9_]{20,}/ },
    { name: 'AWS access key', regex: /AKIA[0-9A-Z]{16}/ },
  ]

  for (const file of [...rootFiles, ...productionFiles]) {
    const text = fs.readFileSync(file, 'utf8')
    assert.equal(text.charCodeAt(0) === 0xfeff, false, `${path.relative(repoRoot, file)} has a UTF-8 BOM`)
    assert.doesNotMatch(text, /\ufffd/, `${path.relative(repoRoot, file)} has replacement characters`)
    for (const pattern of patterns) {
      assert.doesNotMatch(text, pattern.regex, `${path.relative(repoRoot, file)} contains ${pattern.name}`)
    }
  }
})
