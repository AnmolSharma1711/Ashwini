param([switch]$Stop)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
function Start-AshwiniService($folder, $exe, $arguments, $port) {
    $file = "$root\$folder.pid"
    if (Test-Path $file) {
        $idNumber, $ticks = (Get-Content $file) -split ','
        $process = Get-Process -Id $idNumber -ErrorAction SilentlyContinue
        if ($process -and $process.StartTime.Ticks -eq [long]$ticks) {
            if ($Stop) {
                # Windows venv launchers spawn a child Python process.
                taskkill.exe /PID $process.Id /T /F
                if ($LASTEXITCODE) { throw "Failed to stop $folder" }
            }
            else { Write-Host "$folder already started on $port" }
            return
        }
    }
    if ($Stop) { return }
    if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $port) {
        throw "Port $port is already in use. Cannot launch $folder."
    }
    $env:PORT = "$port"
    $process = Start-Process -FilePath $exe -ArgumentList $arguments -WorkingDirectory "$root\$folder" -WindowStyle Hidden -PassThru -RedirectStandardOutput "$root\$folder.log" -RedirectStandardError "$root\$folder.error.log"
    Set-Content $file "$($process.Id),$($process.StartTime.Ticks)"
    Write-Host "$folder starting at http://localhost:$port"
}

$previous = @{}
foreach ($key in 'PYTHONUTF8','REACT_APP_API_URL','VITE_API_BASE_URL','BROWSER','HOST','CI','SKIP_PREFLIGHT_CHECK','GENERATE_SOURCEMAP','PORT') {
    $previous[$key] = [Environment]::GetEnvironmentVariable($key)
}
try {
    $env:PYTHONUTF8 = '1'
    $env:REACT_APP_API_URL = 'http://localhost:8000'
    $env:VITE_API_BASE_URL = $env:REACT_APP_API_URL
    $env:BROWSER = 'none'
    $env:HOST = '127.0.0.1'
    $env:CI = 'true'
    $env:SKIP_PREFLIGHT_CHECK = 'true'
    $env:GENERATE_SOURCEMAP = 'false'
    Start-AshwiniService backend "$root\backend\venv\Scripts\python.exe" 'manage.py runserver 127.0.0.1:8000 --noreload --settings=ashwini_backend.local_settings' 8000
    Start-AshwiniService frontend-main node.exe 'node_modules/react-scripts/scripts/start.js' 4000
    Start-AshwiniService frontend-unified node.exe 'node_modules/react-scripts/scripts/start.js' 3000
    Start-AshwiniService frontend-patient node.exe 'node_modules/vite/bin/vite.js --host 127.0.0.1 --strictPort' 3002
    Start-AshwiniService frontend-patient-mobile node.exe 'node_modules/vite/bin/vite.js --host 127.0.0.1 --strictPort' 3003
} finally {
    foreach ($key in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($key, $previous[$key])
    }
}
