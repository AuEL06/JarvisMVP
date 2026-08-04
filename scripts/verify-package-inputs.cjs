const fs = require('node:fs');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..');
const stagingRoot = path.resolve(process.argv[2] || path.join(repositoryRoot, 'build', 'backend'));
const requiredFiles = [
  'app/main.py',
  '.venv/Scripts/python.exe',
  'requirements.lock.txt',
];
const forbiddenSegments = new Set([
  '.cache',
  '.git',
  '.hg',
  '.mypy_cache',
  '.nox',
  '.pytest_cache',
  '.ruff_cache',
  '.svn',
  '.tox',
  '__pycache__',
  'data',
  'sandbox',
  'scratch',
  'screenshots',
  'test',
  'tests',
  'work',
]);
const forbiddenExtensions = new Set(['.db', '.pyc', '.pyo', '.sqlite', '.sqlite3']);

function walk(directory) {
  const paths = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    paths.push(absolutePath);
    if (entry.isDirectory()) paths.push(...walk(absolutePath));
  }
  return paths;
}

if (!fs.existsSync(stagingRoot)) {
  throw new Error(`Backend staging directory not found: ${stagingRoot}`);
}

const missingFiles = requiredFiles.filter((file) => !fs.existsSync(path.join(stagingRoot, file)));
const rejectedPaths = walk(stagingRoot).filter((absolutePath) => {
  const relativePath = path.relative(stagingRoot, absolutePath);
  const segments = relativePath.split(path.sep).map((segment) => segment.toLowerCase());
  return segments.some((segment) => forbiddenSegments.has(segment))
    || forbiddenExtensions.has(path.extname(relativePath).toLowerCase());
});

if (missingFiles.length || rejectedPaths.length) {
  const details = [];
  if (missingFiles.length) details.push(`missing: ${missingFiles.join(', ')}`);
  if (rejectedPaths.length) {
    details.push(`forbidden: ${rejectedPaths.map((file) => path.relative(stagingRoot, file)).join(', ')}`);
  }
  throw new Error(`Invalid backend staging tree (${details.join('; ')})`);
}

console.log(`Verified backend package inputs at ${stagingRoot}`);
