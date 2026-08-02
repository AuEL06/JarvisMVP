const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const vitestTest = globalThis.__jarvisVitestTest
if (vitestTest) {
  vitestTest('the Electron boot smoke is wired into the dedicated runner', () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'))
    if (!packageJson.scripts['test:electron'].includes('electron/boot-smoke.test.cjs')) {
      throw new Error('test:electron does not run the boot smoke test')
    }
  })
} else {
const { app, BrowserWindow } = require('electron')

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvismvp-boot-smoke-'))
const appData = path.join(testRoot, 'appdata')
const database = path.join(testRoot, 'database')
const userData = path.join(testRoot, 'user-data')

fs.mkdirSync(appData)
fs.mkdirSync(database)
process.env.APPDATA = appData
process.env.JARVIS_DB_DIR = database
app.setPath('userData', userData)
app.commandLine.appendSwitch('disable-gpu')

let finished = false
const finish = (code, error) => {
  if (finished) return
  finished = true
  if (error) console.error(error)
  for (const window of BrowserWindow.getAllWindows()) window.destroy()
  try {
    fs.rmSync(testRoot, { recursive: true, force: true })
  } catch {
    // Chromium can briefly retain files on Windows; they remain under the OS temp directory.
  }
  app.exit(code)
}

const timeout = setTimeout(() => {
  finish(1, 'Electron boot smoke test timed out')
}, 35_000)

const waitFor = async (window, expression, timeoutMs = 10_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await window.webContents.executeJavaScript(expression)) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`Timed out waiting for renderer condition: ${expression}`)
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  const indexUrl = pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html'))
  const startedAt = Date.now()
  await window.loadURL(indexUrl.href)

  const firstFrameHasBoot = await window.webContents.executeJavaScript(
    "Boolean(document.querySelector('.boot-sequence'))",
  )
  if (!firstFrameHasBoot) throw new Error('Boot sequence was absent from the initial renderer frame')

  await waitFor(window, "Boolean(document.querySelector('.jarvis-console'))", 8_000)
  const elapsed = Date.now() - startedAt
  if (elapsed < 3_800 || elapsed > 8_000) {
    throw new Error(`HUD transition took ${elapsed}ms; expected roughly 4200ms`)
  }

  window.show()
  window.hide()
  window.show()
  await new Promise((resolve) => setTimeout(resolve, 250))
  const afterShow = await window.webContents.executeJavaScript(`({
    boot: Boolean(document.querySelector('.boot-sequence')),
    hud: Boolean(document.querySelector('.jarvis-console')),
  })`)
  if (afterShow.boot || !afterShow.hud) {
    throw new Error('Hiding and showing the same window replayed boot or removed the HUD')
  }

  const utilityRoutes = [
    ['orb', '.floating-orb-root'],
    ['chat', 'textarea'],
    ['settings', '[role="tablist"]'],
    ['persona', '.recharts-wrapper'],
    ['dashboard', '.glass-panel'],
  ]
  for (const [view, marker] of utilityRoutes) {
    const utilityUrl = new URL(indexUrl.href)
    utilityUrl.searchParams.set('view', view)
    await window.loadURL(utilityUrl.href)
    await waitFor(window, `Boolean(document.querySelector(${JSON.stringify(marker)}))`)
    const hasBoot = await window.webContents.executeJavaScript(
      "Boolean(document.querySelector('.boot-sequence'))",
    )
    if (hasBoot) throw new Error(`Utility route ${view} displayed the boot sequence`)
  }

  clearTimeout(timeout)
  finish(0)
}).catch((error) => {
  clearTimeout(timeout)
  finish(1, error)
})
}
