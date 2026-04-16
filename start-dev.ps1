$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$backendEnv = Join-Path $backendDir ".env"
$frontendEnv = Join-Path $frontendDir ".env"
$backendEnvExample = Join-Path $backendDir ".env.example"
$frontendEnvExample = Join-Path $frontendDir ".env.example"
$backendDbDir = Join-Path $backendDir "data"

function Write-Step {
    param([string]$Message)
    Write-Host "[启动] $Message" -ForegroundColor Green
}

function Test-PythonDeps {
    python -c "import fastapi, uvicorn, sqlalchemy, openpyxl, pydantic_settings" *> $null
    return $LASTEXITCODE -eq 0
}

function Ensure-EnvFile {
    param(
        [string]$ExamplePath,
        [string]$EnvPath
    )

    if (-not (Test-Path -LiteralPath $EnvPath) -and (Test-Path -LiteralPath $ExamplePath)) {
        Copy-Item -LiteralPath $ExamplePath -Destination $EnvPath
    }
}

Write-Step "准备本地运行环境"

if (-not (Test-Path -LiteralPath $backendDbDir)) {
    New-Item -ItemType Directory -Path $backendDbDir | Out-Null
}

Ensure-EnvFile -ExamplePath $backendEnvExample -EnvPath $backendEnv
Ensure-EnvFile -ExamplePath $frontendEnvExample -EnvPath $frontendEnv

Write-Step "检查 Python 依赖"
if (-not (Test-PythonDeps)) {
    Write-Step "安装后端依赖中，请稍候"
    python -m pip install -r (Join-Path $backendDir "requirements.txt")
}

Write-Step "检查前端依赖"
if (-not (Test-Path -LiteralPath (Join-Path $frontendDir "node_modules"))) {
    Write-Step "安装前端依赖中，请稍候"
    Push-Location $frontendDir
    try {
        npm install
    }
    finally {
        Pop-Location
    }
}

Write-Step "启动后端服务"
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location -LiteralPath '$backendDir'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
)

Write-Step "启动前端服务"
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location -LiteralPath '$frontendDir'; npm run dev -- --host 127.0.0.1 --port 5173"
)

Write-Step "等待服务预热"
Start-Sleep -Seconds 4

Write-Step "打开浏览器"
Start-Process "http://127.0.0.1:5173"

Write-Host ""
Write-Host "前后端已经分别在新窗口中启动。" -ForegroundColor Cyan
Write-Host "如果需要停止服务，直接关闭对应 PowerShell 窗口即可。" -ForegroundColor Cyan
