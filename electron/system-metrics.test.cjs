const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const test = globalThis.__jarvisVitestTest || require('node:test')

const repoRoot = path.resolve(__dirname, '..')
const scriptPath = path.join(__dirname, 'system-metrics.ps1')
const script = fs.readFileSync(scriptPath, 'utf8')
const readSource = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')

function runCollector(prefix = '') {
  const encoded = Buffer.from(`${prefix}\n${script}`, 'utf16le').toString('base64')
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-EncodedCommand', encoded],
    { encoding: 'utf8', timeout: 25_000, windowsHide: true },
  )
  assert.equal(result.error, undefined)
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout.trim())
}

function assertPayloadShape(payload) {
  assert.match(payload.captured_at, /^\d{4}-\d{2}-\d{2}T/)
  assert.equal(typeof payload.source, 'string')
  assert.ok(Array.isArray(payload.unsupported))
  assert.equal(typeof payload.stale, 'boolean')
  assert.ok(payload.error === null || typeof payload.error === 'string')
  assert.ok(payload.cpu === null || typeof payload.cpu === 'object')
  assert.ok(payload.gpu === null || typeof payload.gpu === 'object')
  assert.ok(payload.memory === null || typeof payload.memory === 'object')
  assert.ok(Array.isArray(payload.disks))
  assert.ok(payload.network === null || typeof payload.network === 'object')
  assert.ok(Array.isArray(payload.processes))
  assert.ok(Array.isArray(payload.services))
}

test('actual read-only collector returns truthful process and service contracts', { timeout: 35_000 }, () => {
  const main = readSource('electron/main.cjs')
  const timeoutMatch = main.match(/System metrics collection timed out after (\d+) seconds[\s\S]*?},\s*(\d+)\);/)
  assert.ok(timeoutMatch, 'Electron collector timeout must be explicit')
  const started = Date.now()
  const payload = runCollector()
  const elapsed = Date.now() - started
  assertPayloadShape(payload)
  assert.equal(Number(timeoutMatch[1]) * 1000, Number(timeoutMatch[2]))
  assert.ok(elapsed < Number(timeoutMatch[2]), `collector took ${elapsed}ms but Electron times out at ${timeoutMatch[2]}ms`)

  if (payload.gpu === null) assert.ok(payload.unsupported.includes('gpu'))
  if (payload.processes.length) {
    const process = payload.processes[0]
    assert.equal(typeof process.pid, 'number')
    assert.equal(typeof process.name, 'string')
    assert.ok(process.cpu_pct === null || typeof process.cpu_pct === 'number')
    assert.ok(process.memory_bytes === null || typeof process.memory_bytes === 'number')
  } else {
    assert.ok(payload.unsupported.includes('processes'))
  }
  if (payload.services.length) {
    const service = payload.services[0]
    assert.equal(typeof service.name, 'string')
    assert.equal(typeof service.display_name, 'string')
    assert.equal(typeof service.status, 'string')
    assert.ok(service.start_type === null || typeof service.start_type === 'string')
  } else {
    assert.ok(payload.unsupported.includes('services'))
  }
})

test('forced collector failures return null data and explicit unsupported fields', () => {
  const prefix = `
function Get-Command { return $null }
function Get-CimInstance { throw 'forced collector failure' }
function Get-Counter { throw 'forced collector failure' }
function Get-NetAdapterStatistics { throw 'forced collector failure' }
`
  const payload = runCollector(prefix)
  assertPayloadShape(payload)

  assert.equal(payload.cpu, null)
  assert.equal(payload.gpu, null)
  assert.equal(payload.memory, null)
  assert.deepEqual(payload.disks, [])
  assert.equal(payload.network, null)
  assert.deepEqual(payload.processes, [])
  assert.deepEqual(payload.services, [])
  assert.deepEqual(
    [...payload.unsupported].sort(),
    ['cpu', 'disks', 'gpu', 'memory', 'network', 'processes', 'services'].sort(),
  )
  assert.match(payload.error, /forced collector failure/)
})

test('collector prioritizes NVIDIA and declares process and service source fields', () => {
  assert.ok(script.indexOf('nvidia-smi') < script.indexOf('Win32_VideoController'))
  assert.match(script, /unsupported\.Add\('gpu'\)/)
  assert.match(script, /pid = \[int\]\$_\.IDProcess/)
  assert.match(script, /cpu_pct =/)
  assert.match(script, /memory_bytes =/)
  assert.match(script, /display_name = \$_\.DisplayName/)
  assert.match(script, /status = \$_\.State/)
  assert.match(script, /start_type = \$_\.StartMode/)
})

test('Electron failure envelope contains no invented telemetry', () => {
  const main = readSource('electron/main.cjs')
  const failure = main.slice(main.indexOf('function unavailableSystemMetrics'), main.indexOf('let orbWindow'))

  assert.match(failure, /cpu:\s*null/)
  assert.match(failure, /gpu:\s*null/)
  assert.match(failure, /memory:\s*null/)
  assert.match(failure, /network:\s*null/)
  assert.match(failure, /disks:\s*\[\]/)
  assert.match(failure, /processes:\s*\[\]/)
  assert.match(failure, /services:\s*\[\]/)
  assert.match(failure, /unsupported:\s*\['cpu', 'gpu', 'memory', 'disks', 'network', 'processes', 'services'\]/)
})

test('assigned collectors and hook contain no simulated or fixed fallback values', () => {
  const assigned = [
    'backend/app/services/live_data.py',
    'backend/app/main.py',
    'electron/main.cjs',
    'electron/system-metrics.ps1',
    'src/hooks/useSystemMetrics.ts',
  ].map(readSource).join('\n')

  assert.doesNotMatch(assigned, /Math\.random/)
  assert.doesNotMatch(assigned, /generateSimulated/)
  assert.doesNotMatch(assigned, /cpuUsage:\s*20\s*\+/)
  assert.doesNotMatch(assigned, /gpuUsage:\s*10\s*\+/)
  assert.doesNotMatch(assigned, /memoryTotal:\s*16_?000_?000_?000/)
  assert.doesNotMatch(assigned, /diskTotal:\s*512_?000_?000_?000/)
  assert.match(assigned, /Number\.NaN/)
})
