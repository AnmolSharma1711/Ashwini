param([switch]$SkipInstall)
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\backend"
try {
    if (-not (Test-Path venv\Scripts\python.exe)) {
        python -m venv venv
        if ($LASTEXITCODE) { throw 'Could not create virtual environment' }
    }
    $python = "$PWD\venv\Scripts\python.exe"
    if (!$SkipInstall) {
        & $python -m pip install -r requirements.txt
        if ($LASTEXITCODE) { throw 'Backend installation failed' }
    }
    if (!(Test-Path .env)) {
        $key = & $python -c 'import secrets; print(secrets.token_urlsafe(48))'
        if (!$key) { throw 'Could not generate Django secret' }
        Set-Content .env "SECRET_KEY=$key`nDEBUG=True`nALLOWED_HOSTS=localhost,127.0.0.1" -Encoding ascii
    }
    # Only initialize the local SQLite database.
    & $python manage.py migrate --noinput --settings=ashwini_backend.local_settings
    if ($LASTEXITCODE) { throw 'Migration failed' }
    & $python manage.py local_accounts --settings=ashwini_backend.local_settings
    if ($LASTEXITCODE) { throw 'Local account setup failed' }
    if (!$SkipInstall) {
        foreach ($app in 'frontend-main','frontend-unified','frontend-patient','frontend-patient-mobile') {
            Set-Location "$PSScriptRoot\$app"
            npm.cmd ci --no-audit --no-fund
            if ($LASTEXITCODE) { throw "Installation failed in $app" }
        }
    }
    Write-Host 'Ready. Run .\start-servers.ps1 from the project directory.'
} finally { Pop-Location }
