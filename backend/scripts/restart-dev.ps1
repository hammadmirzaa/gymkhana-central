# Rebuilds the backend and (re)starts it on the port from .env, in the background. Local development helper.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$port = 5200
$line = Select-String -Path .env -Pattern '^PORT=(\d+)' -ErrorAction SilentlyContinue
if ($line) { $port = [int]$line.Matches[0].Groups[1].Value }
Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
npx nest build
if ($LASTEXITCODE -ne 0) { throw "build failed" }
Start-Process -FilePath node -ArgumentList 'dist/main.js' -WorkingDirectory $root -RedirectStandardOutput "$env:TEMP\gk-api.out" -RedirectStandardError "$env:TEMP\gk-api.err" -WindowStyle Hidden
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  try { $h = Invoke-RestMethod "http://localhost:$port/api/health" -TimeoutSec 3; Write-Output "API up on $port : $($h.status)"; exit 0 } catch { }
}
throw "API did not start; see $env:TEMP\gk-api.err"
