const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { app, BrowserWindow } = require('electron')

const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvismvp-electron-smoke-'))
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
  finish(1, 'Electron smoke test timed out')
}, 10_000)

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  await window.loadURL('data:text/html;charset=utf-8,<main id="ready">ready</main>')
  const ready = await window.webContents.executeJavaScript(
    "document.querySelector('#ready')?.textContent",
  )
  if (ready !== 'ready') throw new Error('Electron renderer did not initialize')
  clearTimeout(timeout)
  finish(0)
}).catch((error) => {
  clearTimeout(timeout)
  finish(1, error)
})
