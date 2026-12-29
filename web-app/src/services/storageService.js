import { createDefaultSeed, exportToMarkdown, mergeDayPulseData } from '../data/defaultSeed.js';

export const DAEMON_URL = 'http://127.0.0.1:43210';
const LOCAL_STORAGE_KEY = 'daypulse_data_v1';
const CLIENT_ID_STORAGE_KEY = 'daypulse_google_client_id';
const GOOGLE_API_KEY_STORAGE = 'daypulse_google_api_key';
const APPS_SCRIPT_URL_STORAGE = 'daypulse_apps_script_url';
const APPS_SCRIPT_TOKEN_STORAGE = 'daypulse_apps_script_token';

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

export function getSavedGoogleApiKey(dataApiKey = '') {
  return (
    dataApiKey ||
    localStorage.getItem(GOOGLE_API_KEY_STORAGE) ||
    import.meta.env.VITE_GOOGLE_API_KEY ||
    ''
  ).trim();
}

export function saveGoogleApiKey(apiKey) {
  if (apiKey && apiKey.trim()) {
    localStorage.setItem(GOOGLE_API_KEY_STORAGE, apiKey.trim());
  } else {
    localStorage.removeItem(GOOGLE_API_KEY_STORAGE);
  }
}

export function getSavedAppsScriptConfig(syncConfig = {}) {
  const url = (
    syncConfig?.appsScriptSyncUrl ||
    localStorage.getItem(APPS_SCRIPT_URL_STORAGE) ||
    ''
  ).trim();
  const token = (
    syncConfig?.appsScriptSyncToken ||
    localStorage.getItem(APPS_SCRIPT_TOKEN_STORAGE) ||
    ''
  ).trim();
  return {
    url,
    token,
    configured: url.startsWith('https://') && Boolean(token)
  };
}

export function saveAppsScriptConfig(url = '', token = '') {
  const cleanUrl = (url || '').trim();
  const cleanToken = (token || '').trim();
  if (cleanUrl) localStorage.setItem(APPS_SCRIPT_URL_STORAGE, cleanUrl);
  else localStorage.removeItem(APPS_SCRIPT_URL_STORAGE);
  if (cleanToken) localStorage.setItem(APPS_SCRIPT_TOKEN_STORAGE, cleanToken);
  else localStorage.removeItem(APPS_SCRIPT_TOKEN_STORAGE);
}

// Tracks file versions fetched during this browser session to skip redundant downloads
const webBridgeVersions = new Map();

/**
 * Pulls and merges all device-*.json files (Mac, Windows, Pixel, Web) directly
 * from the user's private Google Apps Script bridge with zero Google Sign-In popup.
 */
export async function pullFromAppsScriptBridge(localData, { forceAll = false } = {}) {
  const { url, token, configured } = getSavedAppsScriptConfig(localData?.syncConfig);
  if (!configured) return { changed: false, data: localData, filesLoaded: 0 };

  const sep = url.includes('?') ? '&' : '?';
  const listRes = await fetch(`${url}${sep}token=${encodeURIComponent(token)}&list=1`);
  if (!listRes.ok) throw new Error(`Cloud sync list failed (${listRes.status})`);
  const listJson = await listRes.json();
  if (!listJson?.ok || !Array.isArray(listJson.files)) {
    throw new Error(listJson?.error || 'Invalid Apps Script sync response');
  }

  let merged = localData;
  let filesLoaded = 0;

  for (const f of listJson.files) {
    if (!f?.name) continue;
    const prevVer = webBridgeVersions.get(f.name) || '';
    if (!forceAll && f.updatedAt && f.updatedAt === prevVer) continue;

    const fileRes = await fetch(
      `${url}${sep}token=${encodeURIComponent(token)}&file=${encodeURIComponent(f.name)}`
    );
    if (!fileRes.ok) continue;
    const parsed = await fileRes.json().catch(() => null);
    if (parsed && parsed.days) {
      merged = mergeDayPulseData(merged, parsed);
      webBridgeVersions.set(f.name, f.updatedAt || String(Date.now()));
      filesLoaded++;
    }
  }

  // Ensure local Apps Script config stays attached
  merged = {
    ...merged,
    syncConfig: {
      ...(merged.syncConfig || {}),
      appsScriptSyncUrl: url,
      appsScriptSyncToken: token
    }
  };

  return { changed: filesLoaded > 0, data: merged, filesLoaded };
}

/**
 * Pushes standalone PWA edits (To-Dos, Check-ins, Metrics, Habits) to `device-web.json`
 * via Apps Script using `text/plain` (CORS simple request -> zero OPTIONS preflight).
 */
export async function pushToAppsScriptBridge(localData) {
  const { url, token, configured } = getSavedAppsScriptConfig(localData?.syncConfig);
  if (!configured) return false;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      token,
      fileName: 'device-web.json',
      data: localData
    })
  });
  if (!res.ok) throw new Error(`Cloud sync push failed (${res.status})`);
  const json = await res.json().catch(() => ({ ok: true }));
  if (json && json.ok === false) throw new Error(json.error || 'Cloud sync rejected');
  return true;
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

// --- Google Drive REST API v3 Direct Browser Sync & Read-Only Friend Sharing ---

let googleAccessToken = null;

export function hasGoogleToken() {
  return Boolean(googleAccessToken);
}

export function requestGoogleDriveToken(clientId, scope = 'https://www.googleapis.com/auth/drive') {
  return new Promise((resolve, reject) => {
    if (!clientId) {
      return reject(new Error('Add your Google OAuth Client ID in Settings -> Google Drive Sync first.'));
    }
    if (!window.google?.accounts?.oauth2) {
      return reject(new Error('Google Identity Services script is still loading. Check your internet connection and retry.'));
    }
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope,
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
  const q = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${folderName.replace(/'/g, "\\'")}' and trashed=false`
  );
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
  const q = encodeURIComponent(
    `name='${fileName.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`
  );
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

/**
 * Strips private API keys & local filesystem paths before creating a read-only snapshot for a friend.
 */
export function buildReadOnlySnapshot(data) {
  return {
    version: data.version || 1,
    updatedAt: new Date().toISOString(),
    readOnlySnapshot: true,
    profile: {
      ...(data.profile || {}),
      name: data.profile?.name || 'DayPulse User'
    },
    goals: data.goals || {},
    categoryRules: data.categoryRules || [],
    days: data.days || {},
    todos: data.todos || [],
    sqlStudyPlan: data.sqlStudyPlan || { title: '', modules: [], reviews: [] }
  };
}

export async function publishSharedSnapshot(data) {
  const cfg = data.syncConfig || {};
  const folderName = cfg.driveFolderName || 'DayPulse Activity Tracker';
  const folderId = cfg.driveFolderId || (await ensureDriveFolder(folderName));

  let shareFileId = cfg.sharedSnapshotFileId;
  if (!shareFileId) {
    const existing = await findFileInFolder(folderId, 'daypulse-shared-snapshot.json');
    if (existing) shareFileId = existing.id;
  }

  const snapshot = buildReadOnlySnapshot(data);
  shareFileId = await upsertDriveFile({
    fileId: shareFileId,
    folderId,
    fileName: 'daypulse-shared-snapshot.json',
    mimeType: 'application/json',
    content: JSON.stringify(snapshot, null, 2)
  });

  // Grant read-only permission ("anyone with link" reader) so friend can view without editing
  await driveFetch(`https://www.googleapis.com/drive/v3/files/${shareFileId}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'reader', type: 'anyone' })
  });

  return {
    fileId: shareFileId,
    updatedData: {
      ...data,
      syncConfig: {
        ...cfg,
        driveFolderId: folderId,
        sharedSnapshotFileId: shareFileId,
        lastSharedAt: new Date().toISOString()
      }
    }
  };
}

export async function fetchSharedSnapshot({ fileId, apiKey = '', useGoogleAuth = false, clientId = '' }) {
  if (!fileId) throw new Error('Missing shared dashboard file ID.');

  if (apiKey) {
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Could not load shared snapshot (${res.status}): ${txt.slice(0, 140)}`);
    }
    return await res.json();
  }

  if (useGoogleAuth) {
    if (!hasGoogleToken()) {
      await requestGoogleDriveToken(clientId, 'https://www.googleapis.com/auth/drive.readonly');
    }
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
    );
    return await res.json();
  }

  throw new Error('NEEDS_AUTH_OR_KEY');
}

export async function pushToGoogleDrive(localData) {
  const cfg = localData.syncConfig || {};
  const folderName = cfg.driveFolderName || 'DayPulse Activity Tracker';
  const folderId = cfg.driveFolderId || (await ensureDriveFolder(folderName));

  let jsonFileId = cfg.driveJsonFileId;
  if (!jsonFileId) {
    const existing = await findFileInFolder(folderId, 'daypulse-data.json');
    if (existing) jsonFileId = existing.id;
  }

  // Smart multi-device merge: pull existing Drive file first so Mac, Windows & Pixel 10 Pro sessions never overwrite each other
  let merged = localData;
  if (jsonFileId) {
    try {
      const existingRes = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${jsonFileId}?alt=media`
      );
      const remoteData = await existingRes.json();
      if (remoteData && remoteData.days) {
        merged = mergeDayPulseData(localData, remoteData);
      }
    } catch {
      // If remote is unreadable/new, proceed with localData
    }
  }

  const syncedAt = new Date().toISOString();
  const payloadToSave = {
    ...merged,
    syncConfig: {
      ...(merged.syncConfig || {}),
      driveFolderId: folderId,
      lastSyncedAt: syncedAt
    }
  };

  // Strip local-only API keys from cloud sync JSON only if user prefers? No, keep private Drive copy complete, only strip on public friend snapshot.
  jsonFileId = await upsertDriveFile({
    fileId: jsonFileId,
    folderId,
    fileName: 'daypulse-data.json',
    mimeType: 'application/json',
    content: JSON.stringify(payloadToSave, null, 2)
  });

  // Also update the human-readable Daily Activity & Habit Log.md in Drive!
  let mdFileId = payloadToSave.syncConfig?.driveMarkdownFileId;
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

  // If a friend read-only snapshot already exists, auto-refresh it too!
  let sharedFileId = payloadToSave.syncConfig?.sharedSnapshotFileId || '';
  if (sharedFileId) {
    try {
      const snap = buildReadOnlySnapshot(payloadToSave);
      await upsertDriveFile({
        fileId: sharedFileId,
        folderId,
        fileName: 'daypulse-shared-snapshot.json',
        mimeType: 'application/json',
        content: JSON.stringify(snap, null, 2)
      });
    } catch {
      // Non-fatal if shared file was deleted
    }
  }

  return {
    ...payloadToSave,
    syncConfig: {
      ...payloadToSave.syncConfig,
      driveFolderId: folderId,
      driveJsonFileId: jsonFileId,
      driveMarkdownFileId: mdFileId,
      sharedSnapshotFileId: sharedFileId,
      lastSyncedAt: syncedAt
    }
  };
}

export async function pullFromGoogleDrive(localData = {}) {
  const syncConfig = localData.syncConfig || {};
  const folderName = syncConfig.driveFolderName || 'DayPulse Activity Tracker';
  const folderId = syncConfig.driveFolderId || (await ensureDriveFolder(folderName));
  const existing = syncConfig.driveJsonFileId
    ? { id: syncConfig.driveJsonFileId }
    : await findFileInFolder(folderId, 'daypulse-data.json');

  if (!existing) {
    throw new Error('No daypulse-data.json found in Google Drive yet. Push from your Mac or Windows machine first!');
  }

  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${existing.id}?alt=media`);
  const remote = await res.json();
  return localData?.days ? mergeDayPulseData(localData, remote) : remote;
}
