const assert = require('node:assert/strict')
const Module = require('node:module')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const test = globalThis.__jarvisVitestTest || require('node:test')

const windows = []
const externalUrls = []
let jarvisHandler
let nextLoadError = null

class MockWebContents {
  constructor() {
    this.handlers = new Map()
    this.session = {
      setPermissionRequestHandler: (handler) => { this.permissionHandler = handler },
    }
  }

  setWindowOpenHandler(handler) {
    this.windowOpenHandler = handler
  }

  on(event, handler) {
    this.handlers.set(event, handler)
  }

  once(event, handler) {
    this.handlers.set(event, handler)
  }

  send() {}
}

class MockBrowserWindow {
  constructor(options) {
    this.options = options
    this.webContents = new MockWebContents()
    this.handlers = new Map()
    this.destroyed = false
    windows.push(this)
  }

  on(event, handler) { this.handlers.set(event, handler) }
  once(event, handler) { this.handlers.set(event, handler) }
  isDestroyed() { return this.destroyed }
  destroy() { this.destroyed = true }
  show() {}
  loadURL(url) {
    this.url = url
    if (nextLoadError) {
      const error = nextLoadError
      nextLoadError = null
      return Promise.reject(error)
    }
    return Promise.resolve()
  }
}
MockBrowserWindow.getAllWindows = () => []
MockBrowserWindow.fromWebContents = () => null

const electronMock = {
  app: {
    isPackaged: true,
    whenReady: () => new Promise(() => {}),
    getPath: () => path.join(__dirname, '.test-user-data'),
    setLoginItemSettings() {},
    on() {},
    quit() {},
  },
  BrowserWindow: MockBrowserWindow,
  ipcMain: { handle: (_channel, handler) => { jarvisHandler = handler } },
  screen: {},
  Tray: class {},
  Menu: { buildFromTemplate: () => ({}) },
  nativeImage: {},
  shell: {
    openExternal: async (url) => { externalUrls.push(url) },
  },
}

const originalLoad = Module._load
Module._load = function load(request, parent, isMain) {
  if (request === 'electron') return electronMock
  return originalLoad.call(this, request, parent, isMain)
}
try {
  require('./main.cjs')
} finally {
  Module._load = originalLoad
}

const packagedUrl = pathToFileURL(path.join(__dirname, '../dist/index.html')).href
const trustedEvent = () => ({ senderFrame: { url: packagedUrl } })
const invokeOpenNews = (url) => jarvisHandler(trustedEvent(), { action: 'open-news', data: { url } })

test.beforeEach(() => {
  windows.length = 0
  externalUrls.length = 0
  nextLoadError = null
})

test('unsafe and malformed schemes are rejected before creating a window', async () => {
  for (const url of ['file:///C:/secret.txt', 'javascript:alert(1)', 'data:text/html,bad', 'not a url']) {
    assert.equal(await invokeOpenNews(url), false)
  }
  assert.equal(windows.length, 0)
  assert.deepEqual(externalUrls, [])
})

test('HTTP news opens in a sandboxed Node-disabled internal window', async () => {
  const url = 'https://news.example.test/story'
  assert.equal(await invokeOpenNews(url), true)

  assert.equal(windows.length, 1)
  assert.equal(windows[0].url, url)
  assert.deepEqual(windows[0].options.webPreferences, {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
  })
  assert.deepEqual(externalUrls, [])
})

test('navigation, popups, redirects, and permission requests remain constrained', async () => {
  await invokeOpenNews('http://news.example.test')
  const contents = windows[0].webContents

  assert.deepEqual(contents.windowOpenHandler({ url: 'file:///C:/secret.txt' }), { action: 'deny' })
  const navigation = { prevented: false, preventDefault() { this.prevented = true } }
  contents.handlers.get('will-navigate')(navigation, 'javascript:alert(1)')
  assert.equal(navigation.prevented, true)
  const redirect = { prevented: false, preventDefault() { this.prevented = true } }
  contents.handlers.get('will-redirect')(redirect, 'data:text/html,bad')
  assert.equal(redirect.prevented, true)
  let permission
  contents.permissionHandler(null, 'media', (allowed) => { permission = allowed })
  assert.equal(permission, false)
})

test('internal creation or navigation failure falls back to the system browser once', async () => {
  const url = 'https://news.example.test/fallback'
  nextLoadError = new Error('navigation failed')

  assert.equal(await invokeOpenNews(url), true)
  assert.deepEqual(externalUrls, [url])
  assert.equal(windows[0].destroyed, true)
})

test('preload exposes only the constrained open-news IPC shape', () => {
  const fs = require('node:fs')
  const preload = fs.readFileSync(path.join(__dirname, 'preload.cjs'), 'utf8')
  assert.match(preload, /openNews:\s*\(url\)\s*=>\s*ipcRenderer\.invoke\('jarvis',\s*\{\s*action:\s*'open-news'/)
})
