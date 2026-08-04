const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = globalThis.__jarvisVitestTest || require('node:test')

const {
  EDGE_MARGIN,
  ORB_SIZE,
  clampOrbPosition,
  restoreOrbPosition,
  selectDisplay,
  snapOrbPosition,
} = require('./orb-position.cjs')

const repoRoot = path.resolve(__dirname, '..')
const readSource = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')
const functionBlock = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end))

test('clamps the orb inside positive and negative work areas', () => {
  assert.deepEqual(
    clampOrbPosition({ x: -3000, y: -900 }, { x: -1920, y: -200, width: 1920, height: 1080 }),
    { x: -1920, y: -200 },
  )
  assert.deepEqual(
    clampOrbPosition({ x: 900, y: 900 }, { x: 0, y: 0, width: 800, height: 600 }),
    { x: 712, y: 512 },
  )
})

test('snaps to the nearest edge while retaining the other coordinate', () => {
  const area = { x: 0, y: 0, width: 800, height: 600 }
  assert.deepEqual(snapOrbPosition({ x: 680, y: 250 }, area), { x: 700, y: 250 })
  assert.deepEqual(snapOrbPosition({ x: 300, y: 20 }, area), { x: 300, y: EDGE_MARGIN })
})

test('selects and restores against a display with negative coordinates', () => {
  const displays = [
    { id: 'left', workArea: { x: -1920, y: -120, width: 1920, height: 1080 } },
    { id: 'primary', workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
  ]

  assert.equal(selectDisplay({ x: -1600, y: 300 }, displays).id, 'left')
  assert.deepEqual(
    restoreOrbPosition({ x: -150, y: 400 }, displays),
    { x: -100, y: 400 },
  )
})

test('restores off-screen positions to the nearest visible display edge', () => {
  const displays = [
    { id: 'left', workArea: { x: -1600, y: 0, width: 1600, height: 900 } },
    { id: 'primary', workArea: { x: 0, y: 0, width: 1920, height: 1040 } },
  ]

  assert.deepEqual(
    restoreOrbPosition({ x: 5000, y: 5000 }, displays),
    { x: 1820, y: 940 },
  )
  assert.deepEqual(restoreOrbPosition(null, [], ORB_SIZE), {
    x: EDGE_MARGIN,
    y: EDGE_MARGIN,
  })
})

test('keeps only the orb topmost and makes all windows movable', () => {
  const source = readSource('electron/main.cjs')
  const main = functionBlock(source, 'function createMainWindow()', 'function createOrbWindow()')
  const orb = functionBlock(source, 'function createOrbWindow()', 'function showMainHideOrb()')
  const utility = functionBlock(source, 'function createWindowByType(type)', "ipcMain.handle('jarvis'")

  assert.match(main, /alwaysOnTop:\s*false/)
  assert.match(main, /movable:\s*true/)
  assert.match(orb, /alwaysOnTop:\s*true/)
  assert.match(orb, /movable:\s*true/)
  assert.match(utility, /alwaysOnTop:\s*false/)
  assert.match(utility, /movable:\s*true/)
})

test('defines draggable headers and excludes interactive controls', () => {
  const statusBar = readSource('src/components/hud/HUDStatusBar.tsx')
  const windowHeader = readSource('src/components/jarvis/WindowHeader.tsx')
  const css = readSource('src/index.css')

  assert.match(statusBar, /className="console-header drag-region"/)
  assert.match(statusBar, /<nav className="primary-nav no-drag"/)
  assert.match(windowHeader, /className=\{cn\("drag-region/)
  assert.match(windowHeader, /className="no-drag[^"]*"/)
  assert.match(css, /\.drag-region\s*\{[^}]*-webkit-app-region:\s*drag/s)
  assert.match(css, /\.drag-region button,[\s\S]*-webkit-app-region:\s*no-drag/)
})

test('scopes the orb document to 88px with hidden overflow', () => {
  const css = readSource('src/index.css')
  const orbRules = css.slice(css.indexOf('html.orb-document'), css.indexOf('::selection'))

  assert.match(orbRules, /html\.orb-document body/)
  assert.match(orbRules, /html\.orb-document #root/)
  assert.match(orbRules, /width:\s*88px/)
  assert.match(orbRules, /min-width:\s*88px/)
  assert.match(orbRules, /height:\s*88px/)
  assert.match(orbRules, /overflow:\s*hidden/)
})

test('uses pointer capture, a drag threshold, and suppresses click after drag', () => {
  const source = readSource('src/components/jarvis/FloatingOrb.tsx')

  assert.match(source, /const DRAG_THRESHOLD = 4/)
  assert.match(source, /setPointerCapture\(event\.pointerId\)/)
  assert.match(source, /Math\.hypot\(dx, dy\) >= DRAG_THRESHOLD/)
  assert.match(source, /if \(hasDragged\.current\) return/)
  assert.match(source, /electronInvoke\("move-orb", finalPosition\)[\s\S]*electronInvoke\("end-orb-drag"\)/)
  assert.match(source, /onPointerCancel=\{finishDrag\}/)
})

test('persists snapped positions, restores on display changes, and exposes the native menu', () => {
  const source = readSource('electron/main.cjs')
  const orbSource = readSource('src/components/jarvis/FloatingOrb.tsx')

  assert.match(source, /orb-position\.json/)
  assert.match(source, /case 'end-orb-drag':[\s\S]*snapOrbPosition[\s\S]*persistOrbPosition/)
  assert.match(source, /case 'open-orb-menu':[\s\S]*Menu\.buildFromTemplate[\s\S]*menu\.popup/)
  assert.match(source, /screen\.on\('display-added', restoreVisibleOrbPosition\)/)
  assert.match(source, /screen\.on\('display-removed', restoreVisibleOrbPosition\)/)
  assert.match(source, /screen\.on\('display-metrics-changed', restoreVisibleOrbPosition\)/)
  assert.match(orbSource, /electronInvoke\("open-orb-menu"\)/)
})
