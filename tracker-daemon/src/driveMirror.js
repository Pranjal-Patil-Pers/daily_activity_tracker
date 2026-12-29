import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportToMarkdown } from './markdownExporter.js';
import { categorizeActivity } from './categorizer.js';

function classifyPhoneEvent(ev, rules = []) {
  if (ev.category && ev.category !== 'auto') return ev.category;
  const matched = categorizeActivity(
    { app: ev.app || '', title: ev.title || '', url: ev.pkg || '', domain: ev.domain || '' },
    rules
  );
  if (matched && matched !== 'other') return matched;

  const hay = `${ev.app || ''} ${ev.pkg || ''}`.toLowerCase();
  if (/youtube|instagram|netflix|tiktok|reddit|twitter|snapchat|prime|hulu|hotstar|twitch|facebook|threads/.test(hay)) {
    return 'distraction';
  }
  if (/linkedin|indeed|glassdoor|handshake/.test(hay)) return 'job_search';
  if (/leetcode|datalemur|sololearn/.test(hay)) return 'study_dsa';
  if (/antigravity|github|termux|vscode/.test(hay)) return 'projects_automation';
  if (/gmail|calendar|docs|drive|notion|slack|whatsapp|messages|contacts/.test(hay)) return 'outreach_admin';
  return 'other';
}

export function compactDayAfkEvents(events = []) {
  if (events.length < 2) return events;
  const sorted = [...events].sort((x, y) => new Date(x.startTime) - new Date(y.startTime));
  const nonAfk = [];
  const afkBySource = new Map();

  for (const ev of sorted) {
    const isAfk = ev.app === 'AFK' || (ev.title || '').startsWith('Away from keyboard');
    if (!isAfk) {
      nonAfk.push(ev);
      continue;
    }
    const src = ev.source || 'macos';
    const startMs = new Date(ev.startTime).getTime();
    const endMs = Math.max(startMs, new Date(ev.endTime || ev.startTime).getTime());
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    const list = afkBySource.get(src) || [];
    const prev = list[list.length - 1];
    if (prev) {
      const prevStartMs = new Date(prev.startTime).getTime();
      const prevEndMs = new Date(prev.endTime).getTime();
      // Standard sorted interval union: merge whenever ev starts before prev ends (+ 120s grace)
      if (startMs <= prevEndMs + 120_000) {
        const nextEndMs = Math.max(prevEndMs, endMs);
        prev.endTime = new Date(nextEndMs).toISOString();
        prev.title = 'Away from keyboard';
        prev.durationSec = Math.max(1, Math.round((nextEndMs - prevStartMs) / 1000));
        continue;
      }
    }
    list.push({
      ...ev,
      app: 'AFK',
      title: 'Away from keyboard',
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec: Math.max(1, Math.round((endMs - startMs) / 1000))
    });
    afkBySource.set(src, list);
  }

  const all = [...nonAfk];
  for (const list of afkBySource.values()) {
    all.push(...list);
  }
  return all.sort((x, y) => new Date(x.startTime) - new Date(y.startTime));
}

function mergePhoneStats(a, b) {
  if (!a && !b) return undefined;
  return {
    unlocks: Math.max(Number(a?.unlocks || 0), Number(b?.unlocks || 0)),
    notifications: Math.max(Number(a?.notifications || 0), Number(b?.notifications || 0)),
    device: b?.device || a?.device || 'Pixel'
  };
}

export function getDeviceTag() {
  if (process.platform === 'darwin') return 'macos';
  if (process.platform === 'win32') return 'windows';
  return process.platform || 'other';
}

export function getDeviceFileName() {
  return `device-${getDeviceTag()}.json`;
}

/**
 * Resolves the local Google Drive for Desktop folder for DayPulse.
 * Uses configuredPath if valid; otherwise auto-detects Google Drive for Desktop on macOS & Windows.
 */
export function resolveDriveMirrorDir(configuredPath = '', folderName = 'DayPulse Activity Tracker') {
  const cleanConfigured = (configuredPath || '').trim();
  if (cleanConfigured) {
    try {
      if (fs.existsSync(cleanConfigured)) return cleanConfigured;
      const parent = path.dirname(cleanConfigured);
      if (fs.existsSync(parent)) {
        fs.mkdirSync(cleanConfigured, { recursive: true });
        return cleanConfigured;
      }
    } catch {
      // Fall through to auto-detect
    }
  }

  const home = os.homedir();

  // macOS: ~/Library/CloudStorage/GoogleDrive-<email>/My Drive/<folderName>
  if (process.platform === 'darwin') {
    const cloudRoot = path.join(home, 'Library', 'CloudStorage');
    try {
      if (fs.existsSync(cloudRoot)) {
        const entries = fs.readdirSync(cloudRoot).filter((n) => n.startsWith('GoogleDrive-'));
        for (const entry of entries) {
          const myDrive = path.join(cloudRoot, entry, 'My Drive');
          if (fs.existsSync(myDrive)) {
            const target = path.join(myDrive, folderName);
            if (!fs.existsSync(target)) {
              fs.mkdirSync(target, { recursive: true });
            }
            return target;
          }
        }
      }
    } catch {
      // Ignore permission errors
    }
  }

  // Windows: G:\My Drive\<folderName>, H:\My Drive, etc., or %USERPROFILE%\Google Drive\My Drive
  if (process.platform === 'win32') {
    const candidates = [
      'G:\\My Drive',
      'H:\\My Drive',
      'I:\\My Drive',
      'D:\\My Drive',
      'E:\\My Drive',
      path.join(home, 'Google Drive', 'My Drive'),
      path.join(home, 'My Drive')
    ];
    for (const base of candidates) {
      try {
        if (fs.existsSync(base)) {
          const target = path.join(base, folderName);
          if (!fs.existsSync(target)) {
            fs.mkdirSync(target, { recursive: true });
          }
          return target;
        }
      } catch {
        // Continue checking drives
      }
    }
  }

  return '';
}

/**
 * Conflict-free merge of two DayPulse datasets (e.g. Mac + Windows + Drive PWA).
 * Preserves local machine-specific syncConfig.localDriveMirrorPath.
 */
export function mergeDayPulseData(local, remote) {
  if (!remote || typeof remote !== 'object' || !remote.days) return local;
  if (!local || typeof local !== 'object' || !local.days) return remote;

  // Partial device-only payloads (e.g. device-phone.json from Google Apps Script)
  // ONLY contribute activityEvents and phoneStats — never touching profile/goals/todos/syncConfig.
  if (remote.partialDeviceOnly) {
    const rules = local.categoryRules || [];
    const mergedDays = { ...(local.days || {}) };
    for (const [date, rDay] of Object.entries(remote.days || {})) {
      const existingDay = mergedDays[date] || {
        date,
        status: 'in_progress',
        primaryTopic: '',
        wakeTime: '',
        firstFocusTime: '',
        metrics: {
          jobApplications: 0,
          sqlProblems: 0,
          sqlNote: '',
          dsaProblems: 0,
          dsaSolvedList: [],
          outreachAdmin: 0,
          outreachNote: '',
          habitsNote: ''
        },
        habitsCompleted: [],
        checkIns: [],
        activityEvents: []
      };

      const evMap = new Map();
      for (const ev of existingDay.activityEvents || []) {
        const key = ev.id || `${ev.source}-${ev.startTime}-${ev.app}`;
        evMap.set(key, ev);
      }
      for (const rawEv of rDay.activityEvents || []) {
        const key = rawEv.id || `${rawEv.source}-${rawEv.startTime}-${rawEv.app}`;
        const existing = evMap.get(key);
        const categorized = {
          ...rawEv,
          category: existing?.category && existing.category !== 'auto'
            ? existing.category
            : classifyPhoneEvent(rawEv, rules)
        };
        if (!existing || Number(categorized.durationSec || 0) >= Number(existing.durationSec || 0)) {
          evMap.set(key, categorized);
        }
      }
      const mergedEvents = Array.from(evMap.values()).sort(
        (x, y) => new Date(x.startTime) - new Date(y.startTime)
      );

      mergedDays[date] = {
        ...existingDay,
        phoneStats: mergePhoneStats(existingDay.phoneStats, rDay.phoneStats),
        activityEvents: mergedEvents
      };
    }

    return {
      ...local,
      days: mergedDays,
      updatedAt: new Date().toISOString()
    };
  }

  const localTs = new Date(local.updatedAt || 0).getTime();
  const remoteTs = new Date(remote.updatedAt || 0).getTime();
  const primary = localTs >= remoteTs ? local : remote;
  const secondary = localTs >= remoteTs ? remote : local;

  const mergedDays = {};
  const allDates = new Set([...Object.keys(local.days || {}), ...Object.keys(remote.days || {})]);

  for (const date of allDates) {
    const a = primary.days?.[date];
    const b = secondary.days?.[date];
    if (!a) {
      mergedDays[date] = b;
      continue;
    }
    if (!b) {
      mergedDays[date] = a;
      continue;
    }

    // Union activityEvents by id (preferring the version with longer durationSec / later endTime)
    const evMap = new Map();
    for (const ev of [...(b.activityEvents || []), ...(a.activityEvents || [])]) {
      const key = ev.id || `${ev.source}-${ev.startTime}-${ev.app}`;
      const existing = evMap.get(key);
      if (!existing || Number(ev.durationSec || 0) >= Number(existing.durationSec || 0)) {
        evMap.set(key, ev);
      }
    }
    const mergedEvents = compactDayAfkEvents(Array.from(evMap.values()));

    // Union checkIns by id
    const ciMap = new Map();
    for (const ci of [...(b.checkIns || []), ...(a.checkIns || [])]) {
      ciMap.set(ci.id || `${ci.startTime}-${ci.note}`, ci);
    }
    const mergedCheckIns = Array.from(ciMap.values()).sort((x, y) =>
      (x.startTime || '').localeCompare(y.startTime || '')
    );

    // Union habits
    const mergedHabits = Array.from(
      new Set([...(b.habitsCompleted || []), ...(a.habitsCompleted || [])])
    );

    // Union DSA solved list
    const dsaMap = new Map();
    for (const item of [...(b.metrics?.dsaSolvedList || []), ...(a.metrics?.dsaSolvedList || [])]) {
      dsaMap.set((item.id || item.name || '').toUpperCase(), item);
    }

    const ma = a.metrics || {};
    const mb = b.metrics || {};
    const mergedPhoneStats = mergePhoneStats(b.phoneStats, a.phoneStats);
    mergedDays[date] = {
      ...b,
      ...a,
      ...(mergedPhoneStats ? { phoneStats: mergedPhoneStats } : {}),
      primaryTopic: a.primaryTopic || b.primaryTopic || '',
      wakeTime: a.wakeTime || b.wakeTime || '',
      firstFocusTime: a.firstFocusTime || b.firstFocusTime || '',
      habitsCompleted: mergedHabits,
      checkIns: mergedCheckIns,
      activityEvents: mergedEvents,
      metrics: {
        ...mb,
        ...ma,
        jobApplications: Math.max(Number(ma.jobApplications || 0), Number(mb.jobApplications || 0)),
        sqlProblems: Math.max(Number(ma.sqlProblems || 0), Number(mb.sqlProblems || 0)),
        dsaProblems: Math.max(Number(ma.dsaProblems || 0), Number(mb.dsaProblems || 0)),
        outreachAdmin: Math.max(Number(ma.outreachAdmin || 0), Number(mb.outreachAdmin || 0)),
        sqlNote: ma.sqlNote || mb.sqlNote || '',
        outreachNote: ma.outreachNote || mb.outreachNote || '',
        habitsNote: ma.habitsNote || mb.habitsNote || '',
        dsaSolvedList: Array.from(dsaMap.values())
      }
    };
  }

  // Merge todos by id (primary wins on conflicts, secondary contributes any missing items)
  const todoMap = new Map();
  for (const t of secondary.todos || []) {
    if (t?.id) todoMap.set(t.id, t);
  }
  for (const t of primary.todos || []) {
    if (t?.id) todoMap.set(t.id, t);
  }

  // Merge SQL study plan (prefer whichever has more progress or newer updatedAt)
  const pPlan = primary.sqlStudyPlan || {};
  const sPlan = secondary.sqlStudyPlan || {};
  const pPlanCount = (pPlan.modules || []).length;
  const sPlanCount = (sPlan.modules || []).length;
  const mergedSqlPlan = pPlanCount >= sPlanCount ? pPlan : sPlan;

  return {
    ...secondary,
    ...primary,
    days: mergedDays,
    todos: Array.from(todoMap.values()),
    sqlStudyPlan: mergedSqlPlan,
    syncConfig: {
      ...(secondary.syncConfig || {}),
      ...(primary.syncConfig || {}),
      // Always keep THIS machine's local mirror path so Mac & Windows never overwrite each other's path
      localDriveMirrorPath: local.syncConfig?.localDriveMirrorPath || ''
    },
    updatedAt: new Date(Math.max(localTs, remoteTs)).toISOString()
  };
}

/**
 * Counts total activity events + check-ins + todos for quick change detection.
 */
function dataSignature(data) {
  let evCount = 0;
  let evDur = 0;
  let ciCount = 0;
  for (const d of Object.values(data?.days || {})) {
    const evs = d.activityEvents || [];
    evCount += evs.length;
    for (const e of evs) evDur += Number(e.durationSec || 0);
    ciCount += (d.checkIns || []).length;
  }
  return `${evCount}:${evDur}:${ciCount}:${(data?.todos || []).length}`;
}

export class DriveMirrorSync {
  constructor() {
    this.mirrorDir = '';
    this.deviceFile = getDeviceFileName();
    this.peerMtimes = new Map();
    this.cloudPeerVersions = new Map();
    this.lastWriteAt = 0;
    this.lastWriteSig = '';
    this.lastCloudWriteAt = 0;
    this.lastCloudWriteSig = '';
    this.lastMarkdownWriteAt = 0;
    this.lastPeerSyncAt = null;
    this.lastCloudSyncAt = null;
    this.lastCloudError = '';
    this.peersSynced = [];
    this.cloudPeersSynced = [];
    this.cloudBusy = false;
  }

  resolve(data) {
    const configured = data?.syncConfig?.localDriveMirrorPath || '';
    const folderName = data?.syncConfig?.driveFolderName || 'DayPulse Activity Tracker';
    this.mirrorDir = resolveDriveMirrorDir(configured, folderName);
    return this.mirrorDir;
  }

  getStatus(data = null) {
    const cloudUrl = (data?.syncConfig?.appsScriptSyncUrl || '').trim();
    const cloudToken = (data?.syncConfig?.appsScriptSyncToken || '').trim();
    const cloudConfigured = cloudUrl.startsWith('https://') && Boolean(cloudToken);
    return {
      active: Boolean(this.mirrorDir) || cloudConfigured,
      localActive: Boolean(this.mirrorDir),
      cloudActive: cloudConfigured,
      path: this.mirrorDir,
      deviceFile: this.deviceFile,
      lastPeerSyncAt: this.lastPeerSyncAt,
      lastCloudSyncAt: this.lastCloudSyncAt,
      lastCloudError: this.lastCloudError,
      peersSynced: Array.from(new Set([...this.peersSynced, ...this.cloudPeersSynced]))
    };
  }

  /**
   * Writes ONLY this machine's per-device JSON file (e.g. device-macos.json or device-windows.json)
   * so Mac and Windows never overwrite each other in Google Drive for Desktop.
   */
  writeLocalDevice(data, { force = false } = {}) {
    const dir = this.resolve(data);
    if (!dir) return false;

    const now = Date.now();
    const sig = dataSignature(data);
    if (!force && (sig === this.lastWriteSig || now - this.lastWriteAt < 60000)) return false;
    this.lastWriteAt = now;
    this.lastWriteSig = sig;

    try {
      const targetPath = path.join(dir, this.deviceFile);
      // Compact JSON (no pretty-print whitespace) keeps Drive Desktop uploads tiny & fast
      fs.writeFileSync(targetPath, JSON.stringify(data), 'utf8');

      // Also refresh human-readable Markdown log at most once every 120s
      if (force || now - this.lastMarkdownWriteAt >= 120000) {
        this.lastMarkdownWriteAt = now;
        const mdPath = path.join(dir, 'Daily Activity & Habit Log.md');
        fs.writeFileSync(mdPath, exportToMarkdown(data), 'utf8');
      }
      return true;
    } catch (err) {
      console.error('[DayPulse] Failed writing Drive Desktop mirror:', err.message);
      return false;
    }
  }

  /**
   * Scans the Google Drive Desktop folder for other machines' device-*.json files
   * (plus daypulse-data.json from the mobile/web PWA) and merges any updated files.
   */
  pullPeers(currentData) {
    const dir = this.resolve(currentData);
    if (!dir) return { changed: false, merged: currentData };

    let entries = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      return { changed: false, merged: currentData };
    }

    const peerFiles = entries.filter(
      (name) =>
        name !== this.deviceFile &&
        ((name.startsWith('device-') && name.endsWith('.json')) || name === 'daypulse-data.json')
    );

    if (peerFiles.length === 0) return { changed: false, merged: currentData };

    const beforeSig = dataSignature(currentData);
    let merged = currentData;
    const syncedNames = [];

    for (const fileName of peerFiles) {
      const fullPath = path.join(dir, fileName);
      try {
        const stat = fs.statSync(fullPath);
        const prevMtime = this.peerMtimes.get(fullPath) || 0;
        if (stat.mtimeMs <= prevMtime) {
          syncedNames.push(fileName);
          continue;
        }
        const raw = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.days) {
          merged = mergeDayPulseData(merged, parsed);
          this.peerMtimes.set(fullPath, stat.mtimeMs);
          syncedNames.push(fileName);
        }
      } catch {
        // File might still be mid-sync by Google Drive Desktop; retry next cycle
      }
    }

    this.peersSynced = syncedNames;
    this.lastPeerSyncAt = new Date().toISOString();
    const afterSig = dataSignature(merged);
    return { changed: afterSig !== beforeSig, merged };
  }

  /**
   * Direct HTTPS sync via the user's private Google Apps Script bridge.
   * Pulls peer device-*.json files (e.g. device-phone.json, device-windows.json) directly
   * from Google Drive Cloud and uploads this machine's compact device-*.json — completely
   * bypassing macOS/Windows Google Drive for Desktop sync delays!
   */
  async syncWithCloudBridge(currentData, { forceWrite = false } = {}) {
    const url = (currentData?.syncConfig?.appsScriptSyncUrl || '').trim();
    const token = (currentData?.syncConfig?.appsScriptSyncToken || '').trim();
    if (!url.startsWith('https://') || !token) {
      return { changed: false, merged: currentData };
    }
    if (this.cloudBusy) return { changed: false, merged: currentData };
    this.cloudBusy = true;

    try {
      const beforeSig = dataSignature(currentData);
      let merged = currentData;
      const syncedNames = [];

      // 1. List peer device-*.json files directly in Google Drive Cloud
      const sep = url.includes('?') ? '&' : '?';
      const listRes = await fetch(`${url}${sep}token=${encodeURIComponent(token)}&list=1`, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15000)
      });
      if (listRes.ok) {
        const listJson = await listRes.json().catch(() => null);
        if (listJson?.ok && Array.isArray(listJson.files)) {
          for (const f of listJson.files) {
            if (!f?.name || f.name === this.deviceFile) continue;
            const prevVer = this.cloudPeerVersions.get(f.name) || '';
            if (f.updatedAt && f.updatedAt === prevVer) {
              syncedNames.push(f.name);
              continue;
            }
            const fileRes = await fetch(
              `${url}${sep}token=${encodeURIComponent(token)}&file=${encodeURIComponent(f.name)}`,
              { redirect: 'follow', signal: AbortSignal.timeout(20000) }
            );
            if (fileRes.ok) {
              const parsed = await fileRes.json().catch(() => null);
              if (parsed && parsed.days) {
                merged = mergeDayPulseData(merged, parsed);
                this.cloudPeerVersions.set(f.name, f.updatedAt || String(Date.now()));
                syncedNames.push(f.name);
              }
            }
          }
        }
      }

      // 2. Push this machine's device-*.json directly to Drive Cloud if changed (max once per 60s)
      const now = Date.now();
      const afterSig = dataSignature(merged);
      if (forceWrite || (afterSig !== this.lastCloudWriteSig && now - this.lastCloudWriteAt >= 60000)) {
        const postRes = await fetch(url, {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token,
            fileName: this.deviceFile,
            data: merged
          }),
          signal: AbortSignal.timeout(25000)
        });
        // Follow Apps Script 302 redirect with GET cleanly
        if (postRes.status >= 300 && postRes.status < 400) {
          const loc = postRes.headers.get('location');
          if (loc) {
            await fetch(loc, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(15000) }).catch(() => {});
          }
        }
        this.lastCloudWriteAt = now;
        this.lastCloudWriteSig = afterSig;
      }

      this.cloudPeersSynced = syncedNames;
      this.lastCloudSyncAt = new Date().toISOString();
      this.lastCloudError = '';
      return { changed: afterSig !== beforeSig, merged };
    } catch (err) {
      this.lastCloudError = err.message || 'Cloud sync failed';
      return { changed: false, merged: currentData };
    } finally {
      this.cloudBusy = false;
    }
  }
}
