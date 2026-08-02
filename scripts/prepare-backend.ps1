param(
    [string]$Python = "py"
)

$ErrorActionPreference = "Stop"

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$backendSource = Join-Path $repositoryRoot "backend"
$buildRoot = Join-Path $repositoryRoot "build"
$stagingRoot = Join-Path $buildRoot "backend"
$runtimeLock = Join-Path $backendSource "requirements.lock.txt"
$stagingPrefix = $buildRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar

function Remove-NonRuntimePythonFiles([string]$Root) {
    Get-ChildItem -LiteralPath $Root -Directory -Recurse |
        Where-Object { $_.Name -in @("__pycache__", ".pytest_cache", "test", "tests") } |
        Sort-Object { $_.FullName.Length } -Descending |
        Remove-Item -Recurse -Force
    Get-ChildItem -LiteralPath $Root -File -Recurse |
        Where-Object { $_.Extension -in @(".pyc", ".pyo") } |
        Remove-Item -Force
}

if (-not $stagingRoot.StartsWith($stagingPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to rebuild a staging path outside $buildRoot"
}
if (-not (Test-Path -LiteralPath $runtimeLock -PathType Leaf)) {
    throw "Runtime lock not found: $runtimeLock"
}

if (Test-Path -LiteralPath $stagingRoot) {
    Remove-Item -LiteralPath $stagingRoot -Recurse -Force
}
New-Item -ItemType Directory -Path $stagingRoot | Out-Null
Copy-Item -LiteralPath (Join-Path $backendSource "app") -Destination $stagingRoot -Recurse
Copy-Item -LiteralPath $runtimeLock -Destination (Join-Path $stagingRoot "requirements.lock.txt")

Remove-NonRuntimePythonFiles $stagingRoot

$virtualEnvironment = Join-Path $stagingRoot ".venv"
if ($Python -eq "py") {
    & $Python -3.12 -m venv $virtualEnvironment
} else {
    & $Python -m venv $virtualEnvironment
}
if ($LASTEXITCODE -ne 0) {
    throw "Unable to create the Python 3.12 staging environment"
}

$stagingPython = Join-Path $virtualEnvironment "Scripts\python.exe"
& $stagingPython -m pip install --disable-pip-version-check --require-hashes --no-deps -r $runtimeLock
if ($LASTEXITCODE -ne 0) {
    throw "Unable to install the locked backend runtime"
}
Remove-NonRuntimePythonFiles $stagingRoot

& node (Join-Path $PSScriptRoot "verify-package-inputs.cjs") $stagingRoot
if ($LASTEXITCODE -ne 0) {
    throw "Backend staging verification failed"
}

Write-Host "Prepared backend runtime at $stagingRoot"
