/**
 * DayPulse Multi-Device Sync — Private Google Apps Script Bridge
 *
 * Powers automatic 4-way cloud sync directly inside your Google Drive
 * `DayPulse Activity Tracker` folder — zero dependency on Google Drive for Desktop:
 *   - Pixel 10 Pro POSTs `device-phone.json` (last 3 days + unlocks/notifications)
 *   - Mac & Windows daemons POST `device-macos.json` / `device-windows.json`
 *     and GET peer `device-*.json` files directly over HTTPS every 30-60s.
 *   - Hosted Phone Browser (`github.io`) auto-pulls & POSTs `device-web.json`.
 *   - Automatically refreshes `daypulse-shared-snapshot.json` (if already published)
 *     in place with all API keys/tokens stripped so your friend's link stays live.
 *
 * DEPLOY / UPDATE:
 * 1. Open https://script.google.com/ -> your DayPulse project -> paste this Code.gs.
 * 2. Keep your chosen secret string in SYNC_TOKEN below (do NOT commit your real secret to a public git repo).
 * 3. First time: Deploy -> New deployment -> Web app (Execute as: Me, Access: Anyone).
 *    Updating existing script (keeps the SAME /exec URL!):
 *    Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.
 */

const SYNC_TOKEN = 'CHANGE_ME_TO_A_LONG_RANDOM_SECRET';
const DRIVE_FOLDER_NAME = 'DayPulse Activity Tracker';
const DEFAULT_PHONE_FILE = 'device-phone.json';
const SHARED_SNAPSHOT_FILE = 'daypulse-shared-snapshot.json';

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

    // Serialize concurrent requests so Drive never creates duplicate device-*.json files
    lock.waitLock(15000);

    const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);

    // Support both Pixel format ({ token, device, updatedAt, days }) and
    // Mac/Windows/Web format ({ token, fileName: "device-macos.json", data: {...} })
    let fileName = DEFAULT_PHONE_FILE;
    let toStore = null;

    if (payload.fileName && /^device-[a-z0-9_-]+\.json$/i.test(payload.fileName) && payload.data) {
      fileName = payload.fileName;
      toStore = payload.data;
    } else {
      toStore = {
        partialDeviceOnly: true,
        device: payload.device || 'Pixel 10 Pro',
        updatedAt: payload.updatedAt || new Date().toISOString(),
        days: payload.days || {}
      };
    }

    const content = JSON.stringify(toStore);
    const existingFiles = folder.getFilesByName(fileName);
    if (existingFiles.hasNext()) {
      const file = existingFiles.next();
      file.setContent(content);
      // Clean up any accidental duplicates if present
      while (existingFiles.hasNext()) {
        existingFiles.next().setTrashed(true);
      }
    } else {
      folder.createFile(fileName, content, MimeType.PLAIN_TEXT);
    }

    // Auto-refresh read-only friend snapshot in place if already published (all private keys stripped)
    if (!toStore.partialDeviceOnly && toStore.days) {
      const snapIter = folder.getFilesByName(SHARED_SNAPSHOT_FILE);
      if (snapIter.hasNext()) {
        const snapFile = snapIter.next();
        snapFile.setContent(JSON.stringify(buildReadOnlySnapshot(toStore)));
      }
    }

    return jsonResponse({
      ok: true,
      savedFile: fileName,
      days: Object.keys((toStore && toStore.days) || {}).length,
      updatedAt: (toStore && toStore.updatedAt) || new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

/**
 * Direct HTTPS reads for Mac, Windows, and hosted Web PWA:
 *   GET ?token=...&list=1                -> list all device-*.json files with lastUpdated timestamps
 *   GET ?token=...&file=device-phone.json -> return the raw JSON contents of that file
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!params.token) {
      return jsonResponse({ ok: true, service: 'DayPulse Multi-Device Sync Bridge' });
    }
    if (params.token !== SYNC_TOKEN) {
      return jsonResponse({ ok: false, error: 'Unauthorized: invalid sync token' });
    }

    const folder = getOrCreateFolder(DRIVE_FOLDER_NAME);

    if (params.list === '1') {
      const files = [];
      const iter = folder.getFiles();
      while (iter.hasNext()) {
        const f = iter.next();
        const name = f.getName();
        if (/^device-[a-z0-9_-]+\.json$/i.test(name)) {
          files.push({
            name: name,
            updatedAt: f.getLastUpdated().toISOString(),
            size: f.getSize()
          });
        }
      }
      return jsonResponse({ ok: true, files: files });
    }

    if (params.file && /^device-[a-z0-9_-]+\.json$/i.test(params.file)) {
      const iter = folder.getFilesByName(params.file);
      if (!iter.hasNext()) {
        return jsonResponse({ ok: false, error: 'File not found: ' + params.file });
      }
      const f = iter.next();
      return ContentService.createTextOutput(f.getBlob().getDataAsString())
        .setMimeType(ContentService.MimeType.JSON);
    }

    return jsonResponse({ ok: true, service: 'DayPulse Multi-Device Sync Bridge' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function buildReadOnlySnapshot(data) {
  return {
    version: data.version || 1,
    updatedAt: data.updatedAt || new Date().toISOString(),
    readOnlySnapshot: true,
    profile: {
      name: (data.profile && data.profile.name) || 'DayPulse User',
      logTitle: (data.profile && data.profile.logTitle) || '',
      trackingRule: (data.profile && data.profile.trackingRule) || '',
      dailyFocusRule: (data.profile && data.profile.dailyFocusRule) || ''
    },
    goals: data.goals || {},
    categoryRules: data.categoryRules || [],
    days: data.days || {},
    todos: data.todos || [],
    sqlStudyPlan: data.sqlStudyPlan || { title: '', modules: [], reviews: [] }
  };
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
