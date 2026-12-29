import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportToMarkdown } from './markdownExporter.js';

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
    const mergedEvents = Array.from(evMap.values()).sort(
      (x, y) => new Date(x.startTime) - new Date(y.startTime)
    );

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
    mergedDays[date] = {
      ...b,
      ...a,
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
    this.lastWriteAt = 0;
    this.lastMarkdownWriteAt = 0;
    this.lastPeerSyncAt = null;
    this.peersSynced = [];
  }

  resolve(data) {
    const configured = data?.syncConfig?.localDriveMirrorPath || '';
    const folderName = data?.syncConfig?.driveFolderName || 'DayPulse Activity Tracker';
    this.mirrorDir = resolveDriveMirrorDir(configured, folderName);
    return this.mirrorDir;
  }

  getStatus() {
    return {
      active: Boolean(this.mirrorDir),
      path: this.mirrorDir,
      deviceFile: this.deviceFile,
      lastPeerSyncAt: this.lastPeerSyncAt,
      peersSynced: this.peersSynced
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
    if (!force && now - this.lastWriteAt < 15000) return false;
    this.lastWriteAt = now;

    try {
      const targetPath = path.join(dir, this.deviceFile);
      fs.writeFileSync(targetPath, JSON.stringify(data, null, 2), 'utf8');

      // Also refresh human-readable Markdown log at most once every 60s
      if (force || now - this.lastMarkdownWriteAt >= 60000) {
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
}
