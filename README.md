# Respiratory Care Assistant — Free PWA Starter

An English, offline-first progressive web app starter for iPhone. The workspace is stored in the browser's IndexedDB and encrypted with AES-GCM using a passphrase-derived key (PBKDF2). No server account or paid subscription is required for the included features.

## Included
- Dashboard and patient directory
- Patient profiles and linked visit history
- Daily tasks
- Manual ventilator readings
- Manual ABG results
- Capture or choose images and save them locally against a patient
- Encrypted backup export and restore
- Offline app shell via service worker
- Dark interface designed for iPhone

## Important limitations
- AI interpretation and automated OCR are **not implemented**. The Smart Scan page only captures/stores images locally. This avoids silently transmitting sensitive clinical images to a third party.
- This is a prototype, not a validated medical device or approved clinical record system.
- Browser-local data is not automatically backed up. Export encrypted backups regularly and keep the backup file and passphrase separately and securely.
- iOS may remove website data under storage pressure or if Safari website data is cleared. Do not use as the sole/official patient record.
- Use synthetic test data only until your organization has approved the privacy, security, retention and clinical workflow.
- All extracted or manually entered clinical values must be verified against the source. The app does not diagnose or recommend treatment.

## Free deployment from Windows
The app must be served from HTTPS for offline PWA features. A simple free option is GitHub Pages.

1. Create a free GitHub account at https://github.com if you do not already have one.
2. Create a new **public** repository, for example `respiratory-care-assistant`. Do not upload real patient data.
3. Upload the files in this folder to the repository root (`index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`).
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.
6. Wait for GitHub Pages to publish the site. Open the provided `https://...github.io/...` URL in Safari on your iPhone.
7. In Safari, tap **Share → Add to Home Screen → Add**.
8. Open it from the new Home Screen icon once while online so the app shell is cached. Then test Airplane Mode.
9. Create your workspace passphrase. Do not forget it; there is no password reset.

### Updating
Upload replacement app files to the repository. Reopen the site online; the service worker will update its cached shell.

## Technical notes
- Data is stored in IndexedDB as one encrypted vault.
- The encryption key is derived locally from the passphrase; the passphrase itself is not stored.
- This starter currently does not provide cloud sync, user accounts, server-side AI, automatic OCR, or multi-device access.
- A CDN font is referenced for visual styling; if unavailable offline, the device's system font is used as fallback.
