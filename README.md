# DayPulse — Personal Daily Activity, Schedule & Mood Tracker

A self-owned replacement for ActivityWatch + manual markdown logging, built specifically for tracking daily schedules, job applications, SQL & DSA study progress, emotional check-ins, to-do lists & ideas, and syncing everything to **Google Drive** for multi-device access.

## What's Inside

| Folder | Purpose | Replaces |
| --- | --- | --- |
| `tracker-daemon/` | Zero-dependency Node.js local API (`127.0.0.1:43210`) + native macOS active window & AFK/idle watcher + Markdown exporter | ActivityWatch Desktop (`aw-server`, `aw-watcher-window`, `aw-watcher-afk`) |
| `chrome-extension/` | Manifest V3 Chrome extension tracking active tab URL/domain/title + quick check-in popup | ActivityWatch Web (`aw-watcher-web`) |
| `macos-widget/` | Native SwiftUI **Floating Desktop Widget + Menu Bar Quick-Logger** (`DayPulseWidget.app`) | Desktop quick-entry widget |
| `web-app/` | Modern React + Tailwind PWA Dashboard (Today & Check-Ins, Activity Alignment Timeline, Goal Reports, To-Do & Ideas, Google Drive Sync) | ActivityWatch Web UI + Manual Markdown Log |

---

## Quick Start on Your Mac

### 1. Start the Local Activity Tracker & Dashboard Server
```bash
cd tracker-daemon
npm start
```
Then open **[http://127.0.0.1:43210](http://127.0.0.1:43210)** in your browser!

To make the tracker start automatically on Mac login (no terminal window needed):
```bash
./tracker-daemon/install-launchagent.sh
```
> **macOS Permission Note:** The first time macOS tracks your active window title, macOS may prompt to allow Terminal / Node to control "System Events" under **System Settings → Privacy & Security → Automation** (and optionally **Accessibility** for window titles).

### 2. Install the Custom Chrome Extension
1. Open Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** ON (top right).
3. Click **Load unpacked** and select `chrome-extension/` inside this repo.
4. Pin **DayPulse Activity Tracker** to your toolbar. You can now safely uninstall ActivityWatch and its Chrome extension!

### 3. Launch the Native macOS Floating Desktop Widget
```bash
open macos-widget/DayPulseWidget.app
```
- Appears as a frosted-glass floating desktop widget AND a **◉ DayPulse** menu bar icon.
- Drag it anywhere on your desktop, toggle pin-on-top, click `+ Jobs / + SQL / + DSA`, tap a mood chip and log a check-in or quick to-do/idea in seconds.
- To rebuild after editing Swift code: `./macos-widget/build-app.sh`.

---

## Hosting & Syncing Everything on Google Drive (Multi-Device Access)

DayPulse stores all data in two human-friendly files in Google Drive:
- `daypulse-data.json` — full structured database (metrics, check-ins, auto-tracked activity, todos, ideas, goals)
- `Daily Activity & Habit Log.md` — auto-generated Markdown log matching your daily log format (optionally linked to an existing Google Drive Markdown file ID in Settings)

### Option A: Access from Phone / Any Device via Google Sign-In (PWA)
1. Deploy the static `web-app/dist/` folder for free to **GitHub Pages**, **Vercel**, or **Cloudflare Pages** (`npm --prefix web-app run build`).
2. Create a free OAuth 2.0 Web Client ID in [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - Enable the **Google Drive API**.
   - Create an **OAuth client ID** (Web application) and add your deployed URL + `http://127.0.0.1:43210` to **Authorized JavaScript origins**.
3. Open **Settings (⚙)** in DayPulse, paste your **Google OAuth Client ID**, and click **Drive Sync** to push/pull from any device!

### Option B: Automatic Mac Folder Mirroring (Google Drive for Desktop)
If you use Google Drive for Desktop on your Mac, open **Settings (⚙)** and set **Mac Local Google Drive Mirror Path** (e.g., `/Users/<you>/Library/CloudStorage/GoogleDrive-<email>/My Drive/DayPulse Activity Tracker`). Every save will automatically mirror both `daypulse-data.json` and `Daily Activity & Habit Log.md` straight to Drive.
