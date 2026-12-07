# DayPulse — Daily Activity, Schedule & Mood Tracker

A lightweight, privacy-first personal productivity suite combining automatic macOS & Chrome activity tracking with daily schedule planning, customizable goal metrics, emotional check-ins, a floating macOS desktop widget, a to-do & ideas backlog, and **Google Drive** sync for multi-device access.

## Features

- **Automatic Activity Tracking (Zero Third-Party Trackers):** Tracks active macOS applications, window titles, AFK/idle time, and active Chrome tabs locally on your machine.
- **Schedule, Mood & Activity Alignment:** Visual 3-track timeline comparing your planned schedule, manual hourly & emotional check-ins, and automatically tracked focus vs. distraction time.
- **Goal Reports & Markdown Export:** Cumulative goal scorecards, daily focus vs. distraction charts, mood distribution insights, and automatic export to a clean Markdown journal (`Daily Activity & Habit Log.md`).
- **Native macOS Floating Desktop Widget & Menu Bar App:** Frosted-glass desktop quick-logger to record moods, check-ins, metric increments, and quick tasks/ideas in seconds.
- **To-Do Lists & Ideas Backlog:** Organize items across **Today / Active**, **Eventually**, and **Ideas Backlog** with one-click promotion to Today.
- **Privacy-First Google Drive Sync:** Your data stays on your local machine and in your private Google Drive—no third-party servers or central database.

---

## Project Structure

| Directory | Description |
| --- | --- |
| `tracker-daemon/` | Zero-dependency Node.js local API (`127.0.0.1:43210`), native macOS active-window & AFK watcher, activity categorizer, and Markdown exporter |
| `chrome-extension/` | Manifest V3 Chrome extension for private local tab tracking and quick check-ins |
| `macos-widget/` | Native SwiftUI floating desktop widget and menu bar quick-logger (`DayPulseWidget.app`) |
| `web-app/` | React + Vite + Tailwind CSS PWA dashboard with direct browser Google Drive sync |

---

## Quick Start (macOS)

### 1. Start the Local Tracker Daemon & Dashboard
```bash
cd tracker-daemon
npm start
```
Build the web dashboard once if you haven't already:
```bash
cd web-app
npm install
npm run build
```
Then open **[http://127.0.0.1:43210](http://127.0.0.1:43210)** in your browser.

To auto-start the tracker daemon on macOS login:
```bash
./tracker-daemon/install-launchagent.sh
```
> **macOS Permissions:** On first run, macOS may prompt for Automation permission (`System Events`) to read active window titles.

### 2. Install the Chrome Extension
1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `chrome-extension/` directory.
4. Pin **DayPulse Activity Tracker** to your toolbar.

### 3. Build & Launch the macOS Floating Desktop Widget
```bash
./macos-widget/build-app.sh
open macos-widget/DayPulseWidget.app
```
- Appears as a draggable floating widget and a **◉ DayPulse** menu bar icon.
- Pin above windows or keep at desktop level, log quick check-ins, increment daily metrics, or capture tasks & ideas without switching apps.

---

## Multi-Device Sync with Google Drive

DayPulse stores your data in two files inside your private Google Drive:
- `daypulse-data.json` — full structured database (metrics, check-ins, tracked activity, to-dos, ideas, goals)
- `Daily Activity & Habit Log.md` — human-readable Markdown log

### Option A: Hosted PWA + Google Sign-In (Access from Any Device)
1. Deploy the static `web-app/dist/` bundle to **GitHub Pages** (via the included `.github/workflows/deploy-pages.yml`), **Vercel**, **Cloudflare Pages**, or **Netlify**.
2. Create a free OAuth 2.0 Web Client ID in [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - Enable the **Google Drive API**.
   - Configure the **OAuth consent screen** (External, Testing mode) and add your Google account under **Test users**.
   - Create an **OAuth client ID** (Web application) and add your hosted origin (e.g., `https://<username>.github.io`) plus `http://127.0.0.1:43210` under **Authorized JavaScript origins**.
3. Either add `VITE_GOOGLE_CLIENT_ID` as a repository secret for automatic builds, or paste your Client ID once inside **Settings (⚙)** in the app and click **Drive Sync**.

### Option B: Local Google Drive Folder Mirroring (macOS)
If you use Google Drive for Desktop, set **Mac Local Google Drive Mirror Path** in **Settings (⚙)** to a folder inside your local Drive directory (e.g., `/Users/<you>/Library/CloudStorage/GoogleDrive-<email>/My Drive/DayPulse Activity Tracker`). Local saves will automatically mirror both JSON and Markdown files to Drive.

---

## Privacy & Security

- **Local-only tracking:** The tracker daemon binds exclusively to `127.0.0.1` and never transmits activity data to third-party servers. Incognito tabs are ignored.
- **No backend database:** When hosted as a static PWA, the site serves only the empty UI shell. Your data lives solely on your Mac and in your private Google Drive, accessible only after signing in with your Google account.
