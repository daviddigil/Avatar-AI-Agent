# Runs ChatCartPro AI Avatar Agent on this Windows PC with Docker Desktop.
# Usage: powershell -ExecutionPolicy Bypass -File .\run-local.ps1
$ErrorActionPreference = 'Continue'
Set-Location -LiteralPath $PSScriptRoot
$url = 'http://localhost:3000'

function Fail($message) { Write-Host ""; Write-Host "STOPPED: $message" -ForegroundColor Red; exit 1 }
function Step($message) { Write-Host ""; Write-Host "== $message" -ForegroundColor Cyan }
function DockerReady { docker info *> $null; return $LASTEXITCODE -eq 0 }

Step 'Checking Docker'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail 'Docker is not installed. Install Docker Desktop, then run this again.' }
if (-not (DockerReady)) {
  $desktop = Join-Path "$env:ProgramFiles" 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path -LiteralPath $desktop) { Write-Host 'Starting Docker Desktop (can take a few minutes)...'; Start-Process -FilePath $desktop }
  else { Write-Host 'Please start Docker Desktop now.' }
  $tries = 0
  while (-not (DockerReady)) {
    $tries++
    if ($tries -gt 60) { Fail 'Docker did not start. Open Docker Desktop, wait for "Engine running", then run this again.' }
    Start-Sleep -Seconds 5
  }
}

Step 'Preparing settings (.env)'
$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
  $old = Join-Path (Split-Path $PSScriptRoot -Parent) 'Avatar-AI-Agent\.env'
  if (Test-Path -LiteralPath $old) { Copy-Item -LiteralPath $old -Destination $envFile; Write-Host 'Copied .env from your old folder.' }
  else { Copy-Item -LiteralPath (Join-Path $PSScriptRoot '.env.example') -Destination $envFile; Write-Host 'Created .env from the example.' }
}
# Drop the example's Ollama address: it does not work from inside Docker.
$lines = @(Get-Content -LiteralPath $envFile -Encoding UTF8 | Where-Object { $_ -notmatch '^\s*SELF_HOSTED_LLM_URL\s*=\s*http://localhost:11434' })

function GetSetting($name) {
  $found = @($script:lines | Where-Object { $_ -match "^\s*$name\s*=" })
  if ($found.Count -eq 0) { return '' }
  return ($found[-1] -split '=', 2)[1].Trim()
}
function SetSetting($name, $value) {
  $script:lines = @($script:lines | Where-Object { $_ -notmatch "^\s*$name\s*=" }) + "$name=$value"
}

if (-not (GetSetting 'SIMLI_API_KEY')) {
  $key = "$(Read-Host 'Paste your Simli API key and press Enter (or just Enter to skip live video)')".Trim()
  if ($key) { SetSetting 'SIMLI_API_KEY' $key }
}
SetSetting 'SIMLI_USE_PRESETS' 'true'
if (-not (GetSetting 'SIMLI_MAX_CONCURRENT')) { SetSetting 'SIMLI_MAX_CONCURRENT' '1' }
if (-not (GetSetting 'SIMLI_PLAN_MINUTES')) { SetSetting 'SIMLI_PLAN_MINUTES' '50' }
# No byte-order mark: Docker would read it as part of the first setting name.
[System.IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object System.Text.UTF8Encoding($false)))

Step 'Building (first time takes a few minutes)'
docker build -t chatcartpro-agent .
if ($LASTEXITCODE -ne 0) { Fail 'The build failed. Send the messages above.' }

Step 'Starting'
docker rm -f ccp *> $null
docker run -d --name ccp -p 3000:3000 --env-file .env -e "PUBLIC_APP_URL=$url" -v chatcartpro-data:/app/data chatcartpro-agent
if ($LASTEXITCODE -ne 0) { Fail 'The container did not start. Is another program using port 3000?' }

for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  try {
    Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 5 | Out-Null
    Write-Host ""; Write-Host "Running at $url/start.html" -ForegroundColor Green
    Start-Process "$url/start.html"
    exit 0
  } catch { }
}
docker logs --tail 30 ccp
Fail 'The app did not answer. Send the messages above.'
