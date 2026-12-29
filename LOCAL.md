# Running Ashwini locally on Windows

Use synthetic data only. This development setup enables Django debugging and stores records in `backend/db.sqlite3`. Device requests require a configured token. Local media is accessible from the development server. Keep the servers on loopback.

From the checkout in PowerShell, run the following on a fresh machine with Python 3.10 and Node.js 22 installed.

```powershell
.\setup.ps1
.\start-servers.ps1
```

Setup installs dependencies, generates a Django secret if the environment file is missing, applies migrations and creates demo accounts only on an empty database. Find their passwords in `backend/demo.env.local`. Keep this file private. Reuse the same accounts after restarting.

| Open | Login |
| --- | --- |
| [Reception and monitoring](http://localhost:4000) | demo_reception or demo_nurse |
| [Doctor](http://localhost:3000) | demo_doctor |
| [Patient](http://localhost:3002) | PAT0001 |
| [Mobile browser preview](http://localhost:3003) | PAT0001 |
| [Django admin](http://localhost:8000/admin/) | demo_admin |
| [Backend health](http://localhost:8000/api/health/) | No login required |

Allow the staff portals time to compile. Each service writes its output and errors to separate `.log` files in this folder. Stop the servers with `.\start-servers.ps1 -Stop` and restart with `.\start-servers.ps1`. Restart after backend changes. Stop the servers before reinstalling packages.

Run the clinic workflow test in a temporary database with the following commands.

```powershell
cd backend
.\venv\Scripts\python.exe manage.py test --settings=ashwini_backend.local_settings
```

## Android and optional services

The debug APK in `frontend-patient-mobile/android/app/build/outputs/apk/debug/app-debug.apk` connects to localhost. With one authorized Android test device or emulator connected and the backend running, use Android SDK platform tools to forward its port to this computer before opening the app.

```powershell
adb reverse tcp:8000 tcp:8000
```

To rebuild from the project root, run `.\build-android-local.ps1`. This requires an Android SDK and a compatible JDK and Gradle combination. The build here used JDK 24 and Gradle 8.14.3.

Uploaded reports use local storage. Automated OCR and summaries require Azure Document Intelligence and Azure OpenAI credentials in `backend/.env`. Restart Django after configuring them. The workflow test simulates an IoT device through the API. Real sensors need separate hardware and connectivity.
