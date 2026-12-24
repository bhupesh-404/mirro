<#
  Starts the whole Mirro stack on this machine without Docker, each service in its own window:
    1. dev PostgreSQL (embedded, port 5432)   3. AI worker (8081)        5. web dev server (5173)
    2. Java API (8080)                        4. realtime engine (1234/1235)
  Then open http://localhost:5173.

  Usage:  powershell -ExecutionPolicy Bypass -File scripts\dev.ps1 [-JavaHome <path to a JDK 21>]
  Close the windows (or press Ctrl+C in each) to stop.
#>
param(
  [string]$JavaHome = $(if ($env:JAVA_HOME -and (Test-Path "$env:JAVA_HOME\bin\javac.exe")) { $env:JAVA_HOME } else { "$env:USERPROFILE\.mirro-tools\jdk-21.0.13.1+2" })
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$JavaHome\bin\java.exe")) { throw "No JDK found at $JavaHome. Pass -JavaHome <path to JDK 21>." }

# Your own settings, such as the AI provider and its key, come from <repo>\.env (git-ignored; copy .env.example).
# Only non-empty values are used, and every service window inherits them. The database and secret values set
# below still win inside the windows, because they must match the local setup.
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) {
  foreach ($line in Get-Content $envFile) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
      $value = $Matches[2].Trim('"').Trim("'")
      if ($value -ne '') { Set-Item -Path "env:$($Matches[1])" -Value $value }
    }
  }
  Write-Host "Loaded your settings from .env (AI provider: $(if ($env:AI_PROVIDER) { $env:AI_PROVIDER } else { 'stub' }))"
}

# Development-only secrets: the same values as the backend's `local` profile.
$shared = @"
`$env:JAVA_HOME='$JavaHome'; `$env:Path="`$env:JAVA_HOME\bin;`$env:Path";
`$env:SPRING_PROFILES_ACTIVE='local'; `$env:EVAL_HOOKS_ENABLED='true';
`$env:DATABASE_HOST='localhost'; `$env:DATABASE_PORT='5432'; `$env:DATABASE_NAME='mirro'; `$env:DATABASE_USER='mirro'; `$env:DATABASE_PASSWORD='mirro';
`$env:JWT_SECRET='local-dev-only-jwt-secret-0123456789abcdef'; `$env:INTERNAL_SECRET='local-dev-only-internal-secret-0123456789';
`$env:API_INTERNAL_URL='http://localhost:8080'; `$env:REALTIME_INTERNAL_URL='http://localhost:1235';
"@

function Start-MirroWindow([string]$title, [string]$folder, [string]$command) {
  $script = "`$Host.UI.RawUI.WindowTitle='Mirro: $title'; $shared Set-Location '$root\$folder'; $command"
  # Encoded, because Start-Process drops the double quotes of a plain -Command, which breaks the script's syntax.
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
  Start-Process powershell -ArgumentList '-NoExit', '-EncodedCommand', $encoded | Out-Null
  Write-Host "Started $title"
}

function Wait-Port([int]$port, [int]$seconds = 180) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { return }
    Start-Sleep -Seconds 1
  }
  throw "Nothing is listening on port $port after $seconds s; check that service's window."
}

Write-Host 'Building the Java services and the realtime engine (first run takes a few minutes)...'
Push-Location "$root\backend"
$env:JAVA_HOME = $JavaHome; $env:Path = "$JavaHome\bin;$env:Path"
.\gradlew.bat :api:bootJar :worker:bootJar :devdb:classes --console=plain -q
if ($LASTEXITCODE) { throw 'The Java build failed; see the output above.' }
Pop-Location
Push-Location "$root\realtime"
if (-not (Test-Path node_modules)) { npm ci; if ($LASTEXITCODE) { throw 'npm ci failed in realtime.' } }
npm run build; if ($LASTEXITCODE) { throw 'The realtime build failed.' }
Pop-Location
Push-Location "$root\web"
if (-not (Test-Path node_modules)) { npm ci; if ($LASTEXITCODE) { throw 'npm ci failed in web.' } }
Pop-Location

Start-MirroWindow 'database' 'backend' '.\gradlew.bat :devdb:run --console=plain'
Wait-Port 5432
Start-MirroWindow 'API' 'backend' 'java -jar api\build\libs\api.jar'
Wait-Port 8080
Start-MirroWindow 'AI worker' 'backend' 'java -jar worker\build\libs\worker.jar'
Start-MirroWindow 'realtime' 'realtime' 'node dist/index.js'
Start-MirroWindow 'web' 'web' 'npm run dev'
Wait-Port 5173
Write-Host "`nMirro is running: http://localhost:5173"
