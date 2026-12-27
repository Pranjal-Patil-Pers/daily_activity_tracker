# DayPulse — Daily Activity, Schedule & Mood Tracker

A lightweight, privacy-first personal productivity suite combining automatic macOS & Chrome activity tracking with daily schedule planning, customizable goal metrics, emotional check-ins, a floating macOS desktop widget, a to-do & ideas backlog, and **Google Drive** sync for multi-device access.

## Features

- **Automatic Multi-Device Activity Tracking (Zero Third-Party Trackers):** Tracks active apps, window titles, and AFK/idle time across **macOS**, **Windows**, **Chrome**, and **Google Pixel / Android** (`android-companion/`), with smart multi-device merging on Drive Sync.
- **Zero-Friction Brain-Dump Capture + MCQ Categorization (UI & Agent Skill):** Press `⌘K` / `Ctrl+K` (or tap the mic button) in the web app—or tell your Antigravity agent directly—to dump any thought on top of your head. DayPulse asks a quick 1-click MCQ to file it under the right life category (`Work / Career`, `Learning / SQL / DSA`, `Personal / Health`, `Errands / Admin`, `Projects / Ideas`) and list (`Today`, `Eventually`, `Ideas`).
- **SQL Interview Coach & Optional Video Explanation Tester:** Paste or upload any SQL study plan to get daily recommended courses and exact problems to solve. Optionally record or upload a short video/audio explaining your SQL solution—Gemini 2.5 Flash grades it like a Senior Data Engineer (Clarity, Correctness, Edge Cases, Optimization) and grills you with interactive interview follow-up questions.
- **Read-Only Friend Accountability Sharing:** Publish a read-only accountability snapshot to Google Drive with one click (`Share` button) so a friend can view your full progress, check-ins, SQL Coach scores, and activity alignment with all edit controls and API keys locked/stripped.
- **Schedule, Mood & Activity Alignment:** Visual 3-track timeline comparing your planned schedule, manual hourly & emotional check-ins, and automatically tracked focus vs. distraction time across Mac, Windows, Browser, and Pixel.
- **Goal Reports & Markdown Export:** Cumulative goal scorecards, daily focus vs. distraction charts, mood distribution insights, and automatic export to a clean Markdown journal (`Daily Activity & Habit Log.md`).
- **Native macOS Floating Desktop Widget & Menu Bar App:** Frosted-glass desktop quick-logger to record moods, check-ins, metric increments, and quick tasks/ideas in seconds.
- **Privacy-First Google Drive Sync:** Your data stays on your devices and in your private Google Drive—no third-party servers or central database.

---

## Project Structure

| Directory | Description |
| --- | --- |
| `tracker-daemon/` | Zero-dependency cross-platform Node.js local API (`127.0.0.1:43210`), native **macOS** & **Windows** active-window + AFK watchers, CLI (`daypulse-cli.js`), ActivityWatch importer, and Markdown exporter |
| `chrome-extension/` | Manifest V3 Chrome extension for private local tab tracking and quick check-ins (works on macOS & Windows) |
| `macos-widget/` | Native SwiftUI floating desktop widget and menu bar quick-logger (`DayPulseWidget.app`) |
| `android-companion/` | Native Kotlin + Jetpack Compose Android app for **Google Pixel 10 Pro** (`UsageStatsManager` app tracking + quick capture + 1-tap PWA/LAN sync) |
| `web-app/` | React + Vite + Tailwind CSS PWA dashboard with Gemini AI (Brain-Dump MCQ + SQL Coach & Video Critique), Google Drive multi-device merge sync, and Read-Only Friend Sharing |
| `.agents/skills/daypulse-capture/` | Antigravity workspace skill enabling conversational brain-dump MCQ capture & SQL interview prep directly in chat |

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

### 4. Track Your Windows Laptop
On your Windows laptop (with Node.js 20+ installed):
```powershell
cd tracker-daemon
npm start
```
To auto-start silently on Windows login:
```powershell
powershell -ExecutionPolicy Bypass -File .\tracker-daemon\install-windows-startup.ps1
```
Load the same `chrome-extension/` in Chrome/Edge on Windows, then click **Drive Sync** in the dashboard to merge Windows, Mac, and Pixel sessions cleanly without overwriting each other.

### 5. Track Your Google Pixel 10 Pro (`android-companion/`)
1. Open `android-companion/` in Android Studio and install on your Pixel 10 Pro (or build via `./gradlew assembleDebug` and `adb install`).
2. Grant **Usage Access** inside the app.
3. Tap **Sync to DayPulse PWA** (or enter your LAN daemon URL) to merge your phone sessions into DayPulse.

### 6. Enable Gemini AI & Friend Read-Only Sharing
- **Gemini AI (Brain-Dump MCQ, SQL Plan Coach & Video Critique):** Paste a free Gemini API key inside **Settings (⚙)** to power multimodal video interview grading and AI study plan parsing.
- **Read-Only Friend Accountability Link:** Click **Share** in the top bar to publish a read-only Google Drive snapshot (`daypulse-shared-snapshot.json`) with all API keys stripped. For zero-login friend access, add a Drive-restricted Google API Key in **Settings (⚙)** before copying the link.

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
