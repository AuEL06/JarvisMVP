const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const repoRoot = path.resolve(__dirname, '..')
const electronDir = path.join(repoRoot, 'electron')
const guiTests = new Set(['boot-smoke.test.cjs', 'smoke-test.cjs'])

function discoverTests(directory) {
  return fs.readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) return discoverTests(entryPath)
      if (!entry.name.endsWith('.test.cjs') || guiTests.has(entry.name)) return []
      return [entryPath]
    })
}

const tests = discoverTests(electronDir).sort((left, right) => left.localeCompare(right, 'en'))
if (tests.length === 0) {
  console.error('No Electron unit tests were found.')
  process.exit(1)
}

const result = spawnSync(
  process.execPath,
  ['--test', '--test-concurrency=1', ...tests],
  { cwd: repoRoot, stdio: 'inherit', windowsHide: true },
)

if (result.error) throw result.error
process.exit(result.status ?? 1)
