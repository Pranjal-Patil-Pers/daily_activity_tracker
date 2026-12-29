#!/usr/bin/env bash
# DayPulse Headless Phone Sync — 1-Command ADB Installer
# Bypasses Android 13-16 "Restricted Settings", grants Usage Access automatically,
# exempts from Doze mode, and pre-configures your Google Apps Script webhook.
#
# Usage:
#   ./phone-sync/install-via-adb.sh <path-to-DayPulse-PhoneSync.apk> <apps-script-exec-url> <sync-token>

set -euo pipefail

APK_PATH="${1:-}"
WEBHOOK_URL="${2:-}"
SYNC_TOKEN="${3:-}"

if [[ -z "$APK_PATH" || ! -f "$APK_PATH" ]]; then
  echo "Usage: $0 <path-to-DayPulse-PhoneSync.apk> <apps-script-exec-url> <sync-token>"
  exit 1
fi

ADB_BIN="$(command -v adb 2>/dev/null || echo "$HOME/Library/Android/sdk/platform-tools/adb")"
if [[ ! -x "$ADB_BIN" ]]; then
  echo "Error: adb not found. Install Android platform-tools or set PATH."
  exit 1
fi

echo "[1/5] Checking connected Android device..."
"$ADB_BIN" devices -l

PKG="com.daypulse.phonesync"

echo "[2/5] Installing $APK_PATH via ADB (bypasses Restricted Settings)..."
"$ADB_BIN" install -r "$APK_PATH"

echo "[3/5] Granting Usage Access (GET_USAGE_STATS) automatically..."
"$ADB_BIN" shell appops set "$PKG" GET_USAGE_STATS allow

echo "[4/5] Whitelisting from Doze battery optimization..."
"$ADB_BIN" shell dumpsys deviceidle whitelist +"$PKG" >/dev/null 2>&1 || true

if [[ -n "$WEBHOOK_URL" && -n "$SYNC_TOKEN" ]]; then
  echo "[5/5] Configuring webhook URL, token, and starting 15-min background sync..."
  "$ADB_BIN" shell am start -n "$PKG/.MainActivity" \
    --es webhook_url "$WEBHOOK_URL" \
    --es token "$SYNC_TOKEN" \
    --ez auto_sync true
else
  echo "[5/5] Launching app (pass webhook URL and token as args 2 & 3 to auto-configure)..."
  "$ADB_BIN" shell am start -n "$PKG/.MainActivity"
fi

echo ""
echo "Done! Your Pixel will now sync UsageStats to Google Drive (device-phone.json) every 15 minutes."
echo "After verifying the first sync succeeded, you never need to open the app again."
