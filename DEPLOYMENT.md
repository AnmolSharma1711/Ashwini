# Ashwini deployment checklist

Use a review branch first. Configure existing auto-deploying projects before merging to main. Keep credentials, patient data, local databases, generated builds and signing keys out of Git.

## Render backend

Use the repository root and [render.yaml](render.yaml). Existing services should use `bash backend/build.sh` and `bash backend/start.sh` from the root. Set manual variables on existing services in the dashboard. Production startup applies migrations normally. Take a backup before an upgrade and verify migration history against a staging copy.

The blueprint retains the existing free plans for evaluation. [Free Render PostgreSQL databases expire after 30 days](https://render.com/docs/free). Use durable storage with tested backups and confirm that the providers are approved for the intended data before using real records.

| Setting | Value |
| --- | --- |
| DEBUG | False |
| SECRET_KEY | Private random value of at least 50 characters. Generate locally with `python -c "import secrets; print(secrets.token_urlsafe(64))"`. Preserve an existing strong key. Rotation invalidates sessions and JWTs. |
| ALLOWED_HOSTS | Backend hostnames only, comma-separated. Include the Render hostname for health checks. |
| TRUST_HTTPS_PROXY | true behind Render's HTTPS proxy. Enable only when the proxy controls the forwarded protocol header. |
| CORS_ALLOWED_ORIGINS | Exact comma-separated HTTPS origins for reception, doctor and patient sites, plus https://localhost for Capacitor Android. No trailing slash or wildcard. |
| DATABASE_URL | Internal PostgreSQL URL provided by the blueprint. |
| CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET | Private media storage credentials. Enable authenticated raw uploads and signed downloads. |
| AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT, AZURE_DOCUMENT_INTELLIGENCE_KEY | HTTPS endpoint and secret for OCR. |
| AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY, AZURE_OPENAI_DEPLOYMENT_NAME | Optional Azure OpenAI summarization. Configure together for AI summaries. |
| DJANGO_SUPERUSER_PASSWORD | Strong first administrator password. Set DJANGO_SUPERUSER_USERNAME and DJANGO_SUPERUSER_EMAIL if desired. Remove the bootstrap password once the first admin can sign in. Existing superusers are preserved. |

The backend enforces HTTPS, secure cookies and one hour of HSTS for its hostname. Django warnings W005 and W021 remain visible by design. Extending HSTS to all subdomains and preloading require separate review by the domain owner.

## Existing data

- New production reports use authenticated raw assets and five-minute download links. Refresh report history to renew an expired link. Existing public Cloudinary assets are not converted automatically. Before switching an existing deployment, inventory and back up old files, migrate them to authenticated raw storage, update the report file references, verify every replacement, then revoke old public access and invalidate cached copies. Keep a rollback copy until verification succeeds.
- Verify existing staff and administrator accounts and correct role assignments before enabling access. Only admins can register staff. Patients with an existing clinic record need reception to verify identity and link an account from Returning patient. The public form never attaches records based on a phone number alone.

## Frontends

Create three Vercel projects using the indicated web root directories. Use Node 22. Set the API origin to the public HTTPS backend URL without a trailing slash or /api. Rebuild after changing browser environment variables. These values are public.

| Directory | API variable | Output |
| --- | --- | --- |
| frontend-main | REACT_APP_API_URL | build |
| frontend-unified | REACT_APP_API_URL | build |
| frontend-patient | VITE_API_BASE_URL | dist |
| frontend-patient-mobile | VITE_API_BASE_URL | dist |

The Android action reads VITE_API_BASE_URL from a GitHub Actions repository variable or secret. Pull requests use a synthetic API origin and do not publish an APK. Branch builds produce a debug APK for testing. Keep release signing credentials outside this repository.

## Monitor provisioning

Manual entry works without a monitor. Apply the devices migration, then register an active monitor under Django admin → Devices. The device ID must match `keys.h`. Supply a unique, randomly generated URL-safe token of at least 32 characters in **New token** and in the ignored `secrets.h`. Django stores only a digest. Existing `DEVICE_TOKENS` environment entries take precedence. Never put credentials in a frontend variable. Set reception's `REACT_APP_DEVICE_ID` to the numeric database key (default 1).

See the [ESP32 setup guide](Documentation/ESP32_SETUP_GUIDE.md) for the board, wiring, private build files and test steps. Only deploy the new firmware. Older sketches generated artificial pulse and saturation values. Device estimates are for prototype testing, and never set the automated triage level.

## Release checks

1. In GitHub Actions require Verify deployment to pass. Confirm the Android build for mobile changes. Review all new source files, including admin assets, templates, tests, frontend components and workflows, before committing.
2. On staging verify /api/health/ returns 200 and /admin/login/ loads with styles over HTTPS. Create test staff with the correct roles. Test patient signup, returning visits, manual vitals, device capture, prescriptions and the patient dashboard with synthetic data.
3. Upload a synthetic report under 4 MB and verify the original, OCR, notes and refreshed download link. Check that the old link expires. Verify the actual Azure, Cloudinary and hardware integrations before using them with patients.
4. Confirm backups, access controls and logging policies with the clinic. Keep the previous app revision and database backup available for rollback. Avoid rolling back to public report access.
