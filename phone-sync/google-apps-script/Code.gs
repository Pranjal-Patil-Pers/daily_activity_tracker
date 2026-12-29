/**
 * DayPulse Phone Sync — Private Google Apps Script Webhook
 *
 * Receives background UsageStatsManager sessions (last 3 days) + Digital Wellbeing
 * unlocks/notifications from your Pixel 10 Pro and writes `device-phone.json`
 * directly into your `DayPulse Activity Tracker` folder in Google Drive.
 *
 * Your Mac & Windows DayPulse daemons automatically detect and merge `device-phone.json`
 * every 30 seconds via Google Drive for Desktop.
 *
 * ONE-TIME DEPLOY (1 minute):
 * 1. Open https://script.google.com/ -> New project -> name it "DayPulse Phone Sync".
 * 2. Paste this entire file into Code.gs and replace CHANGE_ME_TO_A_LONG_RANDOM_SECRET below.
 * 3. Click Deploy -> New deployment -> Type: Web app:
 *      - Execute as: Me (patilpranjal248@gmail.com)
 *      - Who has access: Anyone   (protected by your secret SYNC_TOKEN below)
 * 4. Authorize Drive access once and copy the Web App URL (ends in /exec).
 */

const SYNC_TOKEN = 'CHANGE_ME_TO_A_LONG_RANDOM_SECRET';
const DRIVE_FOLDER_NAME = 'DayPulse Activity Tracker';
const PHONE_FILE_NAME = 'device-phone.json';

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Empty request body' });
    }

    const payload = JSON.parse(e.postData.contents);
    if (!payload.token || payload.token !== SYNC_TOKEN) {
      return jsonResponse({ ok: false, error: 'Unauthorized: invalid sync token' });
    }

    // Serialize concurrent requests so Drive never creates duplicate device-phone.json files
    lock.waitLock(15000);

    const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);
    const toStore = {
      partialDeviceOnly: true,
      device: payload.device || 'Pixel 10 Pro',
      updatedAt: payload.updatedAt || new Date().toISOString(),
      days: payload.days || {}
    };

    const content = JSON.stringify(toStore, null, 2);
    const existingFiles = folder.getFilesByName(PHONE_FILE_NAME);
    if (existingFiles.hasNext()) {
      const file = existingFiles.next();
      file.setContent(content);
      // Clean up any accidental duplicates if present
      while (existingFiles.hasNext()) {
        existingFiles.next().setTrashed(true);
      }
    } else {
      folder.createFile(PHONE_FILE_NAME, content, MimeType.PLAIN_TEXT);
    }

    let eventCount = 0;
    Object.keys(toStore.days).forEach(function (d) {
      const evs = toStore.days[d].activityEvents || [];
      eventCount += evs.length;
    });

    return jsonResponse({
      ok: true,
      savedFile: PHONE_FILE_NAME,
      days: Object.keys(toStore.days).length,
      events: eventCount,
      updatedAt: toStore.updatedAt
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

function doGet() {
  return jsonResponse({ ok: true, service: 'DayPulse Phone Sync Webhook' });
}

function getOrCreateFolder(name) {
  const iter = DriveApp.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return DriveApp.createFolder(name);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
