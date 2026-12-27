# DayPulse Companion (Android — Google Pixel 10 Pro)

Tracks foreground app usage on your Google Pixel 10 Pro using Android's native `UsageStatsManager` and syncs sessions + quick brain-dump tasks directly into your DayPulse dashboard.

## Build & Install on Pixel 10 Pro

1. Open `android-companion/` in **Android Studio** (or build with Gradle if installed: `./gradlew assembleDebug`).
2. Connect your Google Pixel 10 Pro via USB (with USB Debugging enabled) and click **Run** (or `adb install app/build/outputs/apk/debug/app-debug.apk`).
3. Open **DayPulse Companion** on your Pixel and tap **Grant Usage Access** (enables `PACKAGE_USAGE_STATS`).
4. Tap **Sync to DayPulse PWA** to import today's app sessions into your hosted DayPulse dashboard (`https://pranjal-patil-pers.github.io/daily_activity_tracker/`), then tap **Drive Sync** to merge them across your Mac, Windows laptop, and Pixel 10 Pro.
5. *(Optional)* To push directly over Wi-Fi to your Mac or Windows `tracker-daemon`, start the daemon with `DAYPULSE_HOST=0.0.0.0 npm start` and enter `http://<laptop-lan-ip>:43210` in the LAN daemon box.
