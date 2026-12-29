$ErrorActionPreference = 'Stop'
$previousApi = $env:VITE_API_BASE_URL
$previousSdk = $env:ANDROID_HOME
Push-Location "$PSScriptRoot\frontend-patient-mobile"
try {
    $env:VITE_API_BASE_URL = 'http://localhost:8000'
    if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = "$HOME\AppData\Local\Android\Sdk" }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Mobile web build failed' }
    if (Test-Path android) { .\node_modules\.bin\cap.cmd sync android }
    else { .\node_modules\.bin\cap.cmd add android }
    if ($LASTEXITCODE) { throw 'Capacitor setup failed' }
    Set-Location android
    $manifest = 'app/src/debug/AndroidManifest.xml'
    if (!(Test-Path $manifest)) {
        New-Item -ItemType Directory -Force app/src/debug | Out-Null
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:usesCleartextTraffic="true" /></manifest>' | Set-Content $manifest -Encoding ascii
    }
    # The Capacitor 6 wrapper predates JDK 24. Prefer a compatible cached Gradle.
    $cached = Get-ChildItem "$HOME\.gradle\wrapper\dists\gradle-8.14.3-*\*\gradle-8.14.3\bin\gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1
    $gradle = if ($cached) { $cached.FullName } else { '.\gradlew.bat' }
    & $gradle assembleDebug --max-workers=2 --no-daemon
    if ($LASTEXITCODE) { throw 'Android debug build failed' }
    Get-Item app/build/outputs/apk/debug/app-debug.apk
} finally {
    $env:VITE_API_BASE_URL = $previousApi
    $env:ANDROID_HOME = $previousSdk
    Pop-Location
}
