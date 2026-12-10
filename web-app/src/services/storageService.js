import { createDefaultSeed, exportToMarkdown } from '../data/defaultSeed.js';

export const DAEMON_URL = 'http://127.0.0.1:43210';
const LOCAL_STORAGE_KEY = 'daypulse_data_v1';
const CLIENT_ID_STORAGE_KEY = 'daypulse_google_client_id';

export function getSavedGoogleClientId(dataClientId = '') {
  return (
    dataClientId ||
    localStorage.getItem(CLIENT_ID_STORAGE_KEY) ||
    import.meta.env.VITE_GOOGLE_CLIENT_ID ||
    ''
  );
}

export function saveGoogleClientId(clientId) {
  if (clientId) {
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, clientId.trim());
  }
}

export async function fetchFromDaemon() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${DAEMON_URL}/api/data`, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error('Daemon unavailable');
    return await res.json();
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

export async function fetchDaemonHealth() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${DAEMON_URL}/api/health`, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

export async function saveToDaemon(data) {
  try {
    const res = await fetch(`${DAEMON_URL}/api/data`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function loadLocalFallback() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return createDefaultSeed();
}

export function saveLocalFallback(data) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

// --- Google Drive REST API v3 Direct Browser Sync (for multi-device PWA access) ---

let googleAccessToken = null;

export function hasGoogleToken() {
  return Boolean(googleAccessToken);
}

export function requestGoogleDriveToken(clientId) {
  return new Promise((resolve, reject) => {
    if (!clientId) {
      return reject(new Error('Add your Google OAuth Client ID in Settings -> Google Drive Sync first.'));
    }
    if (!window.google?.accounts?.oauth2) {
      return reject(new Error('Google Identity Services script is still loading. Check your internet connection and retry.'));
    }
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/drive',
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error_description || resp.error));
        googleAccessToken = resp.access_token;
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        const msg =
          err?.type === 'popup_failed_to_open'
            ? 'Google Sign-In popup was blocked. Allow popups for this site in Chrome and retry.'
            : err?.type === 'popup_closed'
            ? 'Google Sign-In popup was closed before completing.'
            : err?.message || `Google Sign-In error (${err?.type || 'unknown'})`;
        reject(new Error(msg));
      }
    });
    tokenClient.requestAccessToken({ prompt: googleAccessToken ? '' : 'consent' });
  });
}

async function driveFetch(url, options = {}) {
  if (!googleAccessToken) throw new Error('Not signed in to Google Drive');
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${googleAccessToken}`,
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Drive API error (${res.status}): ${text.slice(0, 180)}`);
  }
  return res;
}

async function ensureDriveFolder(folderName) {
  const q = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${folderName.replace(/'/g, "\\'")}' and trashed=false`);
  const listRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`);
  const listJson = await listRes.json();
  if (listJson.files?.length > 0) return listJson.files[0].id;

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder'
    })
  });
  const created = await createRes.json();
  return created.id;
}

async function findFileInFolder(folderId, fileName) {
  const q = encodeURIComponent(`name='${fileName.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`);
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`);
  const json = await res.json();
  return json.files?.[0] || null;
}

async function upsertDriveFile({ fileId, folderId, fileName, mimeType, content }) {
  if (fileId) {
    const res = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': mimeType },
      body: content
    });
    return (await res.json()).id;
  }

  const boundary = 'daypulse_sync_boundary';
  const metadata = { name: fileName, parents: [folderId], mimeType };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  return (await res.json()).id;
}

export async function pushToGoogleDrive(data) {
  const cfg = data.syncConfig || {};
  const folderName = cfg.driveFolderName || 'DayPulse Activity Tracker';
  const folderId = cfg.driveFolderId || (await ensureDriveFolder(folderName));

  let jsonFileId = cfg.driveJsonFileId;
  if (!jsonFileId) {
    const existing = await findFileInFolder(folderId, 'daypulse-data.json');
    if (existing) jsonFileId = existing.id;
  }

  const syncedAt = new Date().toISOString();
  const payloadToSave = {
    ...data,
    syncConfig: {
      ...cfg,
      driveFolderId: folderId,
      lastSyncedAt: syncedAt
    }
  };

  jsonFileId = await upsertDriveFile({
    fileId: jsonFileId,
    folderId,
    fileName: 'daypulse-data.json',
    mimeType: 'application/json',
    content: JSON.stringify(payloadToSave, null, 2)
  });

  // Also update the human-readable Daily Activity & Habit Log.md in Drive!
  let mdFileId = cfg.driveMarkdownFileId;
  if (!mdFileId) {
    const existingMd = await findFileInFolder(folderId, 'Daily Activity & Habit Log.md');
    if (existingMd) mdFileId = existingMd.id;
  }
  mdFileId = await upsertDriveFile({
    fileId: mdFileId,
    folderId,
    fileName: 'Daily Activity & Habit Log.md',
    mimeType: 'text/markdown',
    content: exportToMarkdown(payloadToSave)
  });

  return {
    ...payloadToSave,
    syncConfig: {
      ...payloadToSave.syncConfig,
      driveFolderId: folderId,
      driveJsonFileId: jsonFileId,
      driveMarkdownFileId: mdFileId,
      lastSyncedAt: syncedAt
    }
  };
}

export async function pullFromGoogleDrive(syncConfig = {}) {
  const folderName = syncConfig.driveFolderName || 'DayPulse Activity Tracker';
  const folderId = syncConfig.driveFolderId || (await ensureDriveFolder(folderName));
  const existing = syncConfig.driveJsonFileId
    ? { id: syncConfig.driveJsonFileId }
    : await findFileInFolder(folderId, 'daypulse-data.json');

  if (!existing) {
    throw new Error('No daypulse-data.json found in Google Drive yet. Push from your Mac first!');
  }

  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`);
  return await res.json();
}
