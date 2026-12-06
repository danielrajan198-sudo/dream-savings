# Dream Savings

A private, offline savings tracker for a keyboard goal. Vanilla HTML/CSS/JS, no frameworks, no backend, no accounts.
Installable on Android as an app (PWA). **All financial records stay on the phone** (IndexedDB) and are never uploaded.

## Features
Earnings with automatic 10% church offering / 90% savings · weekly (Mon–Sun) offering with Paid/Pending ·
withdrawals · new goals + read-only archived goals · JSON backup & restore · installable · works offline.

## Install on Android
1. Open the app's web address in **Chrome** on your phone (once, with internet).
2. Tap the **⋮ menu → Install app** (or "Add to Home screen" → Install).
3. Open **Dream Savings** from your home screen. It opens in its own window and works without internet.

## Privacy
This repository contains only the app's code and icons. Your earnings, offerings, withdrawals and goals live
in your phone's browser storage and are not in this repository. Use Settings → Backup data to keep a copy,
and keep those backup files private (never commit them; `.gitignore` blocks them).

## Run locally
    python3 -m http.server 8000      # then open http://localhost:8000

## How to update the app (developer)
1. Change the files you need.
2. **Run `node tools/stamp.js`** (this gives the service worker a new version id, so phones notice the change).
3. Run the tests: `sh tests/run-all.sh` (needs Node, and Python + Playwright for the browser tests).
4. Commit and push to `main`. GitHub Pages redeploys in about a minute.
5. On phones, the app shows **"A new version is ready — Update"**. Tapping Update loads it. Data is never touched by updates.

If you forget step 2, `node tests/sw.test.js` fails and tells you.

## Structure
    index.html, manifest.webmanifest, sw.js      app shell, install info, offline support
    css/styles.css                               design
    js/money.js weeks.js backup.js               money maths, Mon–Sun weeks, backup validation (pure, unit-tested)
    js/db.js store.js                            IndexedDB (v2 schema) + all financial operations
    js/pwa.js                                    service-worker registration, update banner, offline notice
    js/ui/*.js js/app.js                         screens + router
    icons/                                       app icons (regenerate: python3 tools/make-icons.py)
    tools/stamp.js                               stamps sw.js with a build id
    tests/                                       unit tests (node) and browser tests (tests/e2e, Playwright)

## Data (IndexedDB v2)
goals, earnings, withdrawals, weekPayments, meta. Weekly offerings are derived from earnings, never stored.
