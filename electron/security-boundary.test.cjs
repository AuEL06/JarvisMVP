const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const Module = require('node:module')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const test = globalThis.__jarvisVitestTest || require('node:test')

process.resourcesPath = path.join(__dirname, '.test-resources')

const windows = []
const spawned = []
const requests = []
let readyCallback
let jarvisHandler
const tokenCalls = []

class MockWebContents {
  constructor() {
    this.handlers = new Map()
    this.session = {
      setPermissionRequestHandler: (handler) => { this.permissionHandler = handler },
    }
  }
  setWindowOpenHandler(handler) { this.windowOpenHandler = handler }
  on(event, handler) { this.handlers.set(event, handler) }
  once(event, handler) { this.handlers.set(event, handler) }
  send() {}
}

class MockBrowserWindow {
  constructor(options) {
    this.options = options
    this.webContents = new MockWebContents()
    this.handlers = new Map()
    windows.push(this)
  }
  loadURL(url) { this.url = url; return Promise.resolve() }
  once(event, handler) { this.handlers.set(event, handler) }
  on(event, handler) { this.handlers.set(event, handler) }
  getSize() { return [this.options.width, this.options.height] }
  setPosition() {}
  show() {}
  hide() {}
  focus() {}
  isDestroyed() { return false }
}
MockBrowserWindow.getAllWindows = () => windows
MockBrowserWindow.fromWebContents = () => null

class MockTray {
  setToolTip() {}
  setContextMenu() {}
  on() {}
}

function fakeProcess(command) {
  const child = new EventEmitter()
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.kill = () => {}
  if (String(command).toLowerCase().endsWith('powershell.exe')) {
    queueMicrotask(() => child.emit('error', new Error('collector unavailable')))
  }
  return child
}

const electronMock = {
  app: {
    isPackaged: true,
    isQuiting: false,
    whenReady: () => ({ then(callback) { readyCallback = callback } }),
    getPath: () => path.join(__dirname, '.test-user-data'),
    setLoginItemSettings() {},
    on() {},
    quit() {},
  },
  BrowserWindow: MockBrowserWindow,
  ipcMain: { handle: (_channel, handler) => { jarvisHandler = handler } },
  screen: {
    getPrimaryDisplay: () => ({
      workAreaSize: { width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    }),
    getAllDisplays: () => [],
    on() {},
  },
  Tray: MockTray,
  Menu: { buildFromTemplate: () => ({}) },
  nativeImage: {
    createEmpty: () => ({}),
    createFromPath: () => ({ resize: () => ({}) }),
  },
  shell: { openExternal: async () => {}, openPath: async () => '' },
}

const actualFs = require('node:fs')
const originalLoad = Module._load
Module._load = function load(request, parent, isMain) {
  if (request === 'electron') return electronMock
  if (request === 'node:crypto') return {
    randomBytes(size) {
      tokenCalls.push(size)
      return { toString(encoding) { tokenCalls.push(encoding); return 'generated-launch-token' } }
    },
  }
  if (request === 'child_process') return {
    spawn(command, args, options) {
      const child = fakeProcess(command)
      spawned.push({ command, args, options, child })
      return child
    },
  }
  if (request === 'http') return {
    request(options) {
      const req = new EventEmitter()
      const record = { options, body: null }
      requests.push(record)
      req.end = (body) => { record.body = body }
      req.destroy = () => {}
      return req
    },
  }
  if (request === 'fs') return {
    ...actualFs,
    existsSync(value) {
      return String(value).toLowerCase().endsWith('python.exe') || actualFs.existsSync(value)
    },
  }
  return originalLoad.call(this, request, parent, isMain)
}
try {
  require('./main.cjs')
} finally {
  Module._load = originalLoad
}

const packagedUrl = pathToFileURL(path.join(__dirname, '../dist/index.html')).href
const trustedEvent = () => ({ senderFrame: { url: packagedUrl } })

test('generates one launch token and passes it to the backend environment', () => {
  readyCallback()
  assert.deepEqual(tokenCalls, [32, 'base64url'])
  assert.equal(spawned[0].options.env.JARVIS_API_TOKEN, 'generated-launch-token')
  assert.equal(
    spawned[0].options.env.JARVIS_DB_DIR,
    path.join(__dirname, '.test-user-data', 'data'),
  )
})

test('operational events authenticate with the same launch token', async () => {
  await jarvisHandler(trustedEvent(), { action: 'system-metrics' })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].options.headers['X-Jarvis-Token'], 'generated-launch-token')
})

test('API token IPC accepts the packaged renderer and rejects untrusted senders', async () => {
  assert.equal(
    await jarvisHandler(trustedEvent(), { action: 'get-api-token' }),
    'generated-launch-token',
  )
  await assert.rejects(
    jarvisHandler({ senderFrame: { url: 'https://attacker.example/' } }, { action: 'get-api-token' }),
    /Untrusted IPC sender/,
  )
})

test('local windows enable Electron isolation and deny remote navigation and popups', () => {
  const localWindow = windows[0]
  assert.deepEqual(localWindow.options.webPreferences, {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
  })
  assert.deepEqual(
    localWindow.webContents.windowOpenHandler({ url: 'https://attacker.example/' }),
    { action: 'deny' },
  )
  const remote = { prevented: false, preventDefault() { this.prevented = true } }
  localWindow.webContents.handlers.get('will-navigate')(remote, 'https://attacker.example/')
  assert.equal(remote.prevented, true)

  const local = { prevented: false, preventDefault() { this.prevented = true } }
  localWindow.webContents.handlers.get('will-navigate')(local, `${packagedUrl}?view=settings`)
  assert.equal(local.prevented, false)
})
