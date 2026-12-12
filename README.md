# Ledger — Personal Finance Tracker

A private personal-finance app (React + Tailwind + Recharts). Data lives on your devices. Optional sync goes through a private GitHub repo, end-to-end encrypted.

## Use it
- **Phone and computer:** https://mabood2003.github.io/financeTracker/. Install it from the browser menu (Android: ⋮ → Install app; iPhone: Share → Add to Home Screen). It works offline.
- **Offline file:** open **`dist/index.html`**. It's a single self-contained file, with no server or internet needed.

Each browser (and each file location) has its own storage. Use sync, the save folder, or **Settings & Data → Export / Import** to move data between them.

### Sync across devices (Settings & Data → Sync across devices)
- One encrypted file, `ledger.enc.json`, in a **private** repo (e.g. `ledger-data`), accessed with a fine-grained token limited to that repo (Contents: read & write).
- Encrypted on the device with AES-256-GCM, using a key from your passphrase (PBKDF2-SHA256, 600k iterations). GitHub only ever stores ciphertext, and the passphrase never leaves your devices.
- Each device works offline. A sync runs a few seconds after each change, every 30 s while the app is open, and when you return to the app.
  - Changes merge record by record against the last version both devices agreed on, and uploads are conditional on that version, so devices never overwrite each other.
  - Both devices editing the same record: the syncing device wins. A record edited on one device and deleted on the other is kept.
- **Link a device** shows a QR code with the repo and token. The passphrase is typed on the new device.
- **Version history** lists every sync (GitHub keeps each commit), and any version can be restored.

### Save folder (Chrome/Edge on a computer)
Settings & Data → Save folder → *Choose folder…*.
- Every change is also written to `ledger.json`, plus one dated copy per day in `backups/` (the last 30 are kept).
- If the browser's storage is wiped, the welcome screen's *Restore from your save folder* brings everything back.
- Before anything in the folder is replaced, a copy is kept in `backups/`.

## Develop
```bash
npm install
npm run dev     # live dev server
npm run build   # rebuilds dist/ (index.html + install/offline files)
```
Pushing to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`, repo Settings → Pages → Source: GitHub Actions).

## Layout
- `src/lib/`:
  - store & persistence (`store.jsx`)
  - save folder (`autosave.jsx`)
  - sync (`sync.jsx`, `merge.js`, `crypto.js`, `github.js`)
  - calculations (`finance.js`)
  - dates, CSV, formatting, sample data
- `src/views/`: Dashboard, Accounts (+ Investments), Transactions, Budgets, Recurring, Goals (+ NetWorthGoal planner)
- `src/components/`: shared UI, modals, chart helpers, AutoSave & Sync UI
- `public/`: install manifest, icons, offline service worker
