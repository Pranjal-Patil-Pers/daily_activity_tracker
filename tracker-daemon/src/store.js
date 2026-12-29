import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeedData } from './seedData.js';
import { categorizeActivity, extractDomain } from './categorizer.js';
import { exportToMarkdown } from './markdownExporter.js';
import { DriveMirrorSync } from './driveMirror.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const DATA_FILE = path.join(DATA_DIR, 'daypulse-data.json');
const MARKDOWN_FILE = path.join(DATA_DIR, 'Daily Activity & Habit Log.md');

export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTimeString(date = new Date()) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export class DayPulseStore {
  constructor() {
    this.data = null;
    this.lastBrowserHeartbeatAt = 0;
    this.currentActivity = null;
    this.saveTimer = null;
    this.driveMirror = new DriveMirrorSync();
    this.load();
  }

  load() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DATA_FILE)) {
      try {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        this.data = JSON.parse(raw);
      } catch (err) {
        console.error('[DayPulse] Failed to parse data file, falling back to seed:', err.message);
        this.data = createSeedData();
      }
    } else {
      this.data = createSeedData();
      this.saveNow();
    }
    this.ensureDay(getLocalDateString());
    this.compactAfkEvents();
    // Immediately pull any peer device files from Google Drive for Desktop & publish our device file
    this.syncWithDriveMirror({ forceWrite: true });
  }

  /**
   * Collapses consecutive 1-minute AFK entries created by older watcher versions
   * into single continuous AFK blocks (shrinks bloated 12MB JSON down to ~300KB).
   */
  compactAfkEvents() {
    let removed = 0;
    for (const day of Object.values(this.data.days || {})) {
      const evs = day.activityEvents || [];
      if (evs.length < 2) continue;
      const compacted = [];
      for (const ev of evs) {
        const isAfk = ev.app === 'AFK' || (ev.title || '').startsWith('Away from keyboard');
        const prev = compacted[compacted.length - 1];
        const prevIsAfk = prev && (prev.app === 'AFK' || (prev.title || '').startsWith('Away from keyboard'));
        if (isAfk && prevIsAfk && prev.source === ev.source) {
          const gapSec = (new Date(ev.startTime).getTime() - new Date(prev.endTime).getTime()) / 1000;
          if (gapSec >= -60 && gapSec <= 120) {
            prev.title = 'Away from keyboard';
            if (new Date(ev.endTime).getTime() > new Date(prev.endTime).getTime()) {
              prev.endTime = ev.endTime;
            }
            prev.durationSec = Math.max(
              Number(prev.durationSec || 0) + Number(ev.durationSec || 0),
              Math.round((new Date(prev.endTime).getTime() - new Date(prev.startTime).getTime()) / 1000)
            );
            removed++;
            continue;
          }
        }
        compacted.push(isAfk ? { ...ev, title: 'Away from keyboard' } : ev);
      }
      if (compacted.length !== evs.length) {
        day.activityEvents = compacted;
      }
    }
    if (removed > 0) {
      console.log(`[DayPulse] Compacted ${removed} fragmented AFK events.`);
      this.saveNow({ forceMirror: true });
    }
  }

  ensureDay(dateStr) {
    if (!this.data.days) this.data.days = {};
    if (!this.data.days[dateStr]) {
      this.data.days[dateStr] = {
        date: dateStr,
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
    }
    return this.data.days[dateStr];
  }

  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 1000);
  }

  saveNow({ forceMirror = false } = {}) {
    this.data.updatedAt = new Date().toISOString();
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const jsonStr = JSON.stringify(this.data, null, 2);
    const mdStr = exportToMarkdown(this.data);
    fs.writeFileSync(DATA_FILE, jsonStr, 'utf8');
    fs.writeFileSync(MARKDOWN_FILE, mdStr, 'utf8');

    // Conflict-free per-device mirror to Google Drive for Desktop (e.g. device-macos.json / device-windows.json)
    if (this.driveMirror.writeLocalDevice(this.data, { force: forceMirror })) {
      if (!this.data.syncConfig) this.data.syncConfig = {};
      this.data.syncConfig.lastSyncedAt = new Date().toISOString();
    }
  }

  syncWithDriveMirror({ forceWrite = false } = {}) {
    const { changed, merged } = this.driveMirror.pullPeers(this.data);
    if (changed) {
      this.data = merged;
      this.saveNow({ forceMirror: true });
      return { changed: true, mirror: this.driveMirror.getStatus(this.data) };
    }
    if (forceWrite) {
      this.driveMirror.writeLocalDevice(this.data, { force: true });
    }
    return { changed: false, mirror: this.driveMirror.getStatus(this.data) };
  }

  async syncWithCloudBridge({ forceWrite = false } = {}) {
    const { changed, merged } = await this.driveMirror.syncWithCloudBridge(this.data, { forceWrite });
    if (changed) {
      this.data = merged;
      this.saveNow({ forceMirror: false });
      return { changed: true, mirror: this.driveMirror.getStatus(this.data) };
    }
    return { changed: false, mirror: this.driveMirror.getStatus(this.data) };
  }

  replaceAll(newData) {
    this.data = {
      ...this.data,
      ...newData,
      updatedAt: new Date().toISOString()
    };
    this.saveNow({ forceMirror: true });
    // Trigger immediate cloud bridge sync when settings/data are saved
    this.syncWithCloudBridge({ forceWrite: true }).catch(() => {});
    return this.data;
  }

  recordHeartbeat(payload) {
    const now = new Date();
    const nowMs = now.getTime();
    const dateStr = getLocalDateString(now);
    const day = this.ensureDay(dateStr);

    const source = payload.source || (process.platform === 'win32' ? 'windows' : 'macos');
    const device = payload.device || '';
    const app = payload.app || (source === 'chrome' ? 'Google Chrome' : 'Unknown');
    const url = payload.url || '';
    const domain = payload.domain || extractDomain(url);
    const title = payload.title || domain || app;
    const intervalSec = Math.max(1, Math.min(60, Number(payload.intervalSec || 5)));

    // If Chrome extension is actively reporting, skip duplicate generic OS Chrome window polls
    if (source === 'chrome') {
      this.lastBrowserHeartbeatAt = nowMs;
    } else if (
      (source === 'macos' || source === 'windows') &&
      !payload.isAfk &&
      app.toLowerCase().includes('chrome') &&
      nowMs - this.lastBrowserHeartbeatAt < 15000
    ) {
      return this.currentActivity;
    }

    const category = payload.isAfk
      ? 'breaks_movement'
      : categorizeActivity({ app, title, url, domain }, this.data.categoryRules || []);

    this.currentActivity = {
      source,
      device,
      app,
      title,
      url,
      domain,
      category,
      timestamp: now.toISOString()
    };

    const events = day.activityEvents || (day.activityEvents = []);
    const last = events[events.length - 1];
    const nowIso = now.toISOString();

    if (last) {
      const lastEndMs = new Date(last.endTime).getTime();
      const gapSec = (nowMs - lastEndMs) / 1000;
      const bothAfk = last.app === 'AFK' && app === 'AFK' && last.source === source;
      const sameTarget =
        bothAfk ||
        (last.source === source &&
          last.app === app &&
          last.category === category &&
          (domain ? last.domain === domain : last.title === title));

      if (sameTarget && gapSec >= -5 && gapSec <= 45) {
        last.endTime = nowIso;
        last.title = title;
        if (url) last.url = url;
        last.durationSec = Math.max(
          intervalSec,
          Math.round((nowMs - new Date(last.startTime).getTime()) / 1000)
        );
        this.scheduleSave();
        return this.currentActivity;
      }
    }

    events.push({
      id: `act-${source}-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      source,
      device,
      app,
      title,
      url,
      domain,
      category,
      startTime: new Date(nowMs - intervalSec * 1000).toISOString(),
      endTime: nowIso,
      durationSec: intervalSec
    });

    this.scheduleSave();
    return this.currentActivity;
  }

  importAndroidEvents({ events = [], todos = [], device = 'Pixel 10 Pro' } = {}) {
    const rules = this.data.categoryRules || [];
    let added = 0;

    for (const ev of events) {
      if (!ev || !ev.startTime) continue;
      const dateStr = ev.date || getLocalDateString(new Date(ev.startTime));
      const day = this.ensureDay(dateStr);
      const list = day.activityEvents || (day.activityEvents = []);
      const id = ev.id || `and-${ev.startTime}-${ev.app || 'app'}`;
      if (list.some((x) => x.id === id)) continue;

      const app = ev.app || 'Android App';
      const title = ev.title || app;
      const category =
        ev.category || categorizeActivity({ app, title, url: ev.pkg || '', domain: '' }, rules);

      list.push({
        id,
        source: 'android',
        device,
        app,
        title,
        url: '',
        domain: '',
        category,
        startTime: ev.startTime,
        endTime: ev.endTime || ev.startTime,
        durationSec: Number(ev.durationSec || 0)
      });
      list.sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
      added++;
    }

    let todosAdded = 0;
    if (Array.isArray(todos) && todos.length > 0) {
      const seen = new Set((this.data.todos || []).map((t) => t.id));
      for (const t of todos) {
        if (!t?.title || (t.id && seen.has(t.id))) continue;
        this.addTodo(t);
        todosAdded++;
      }
    }

    if (added > 0) this.saveNow();
    return { added, todosAdded };
  }

  addCheckIn({ date, startTime, endTime = '', mood = 'neutral', moodTags, energy = 3, category = 'other', note = '' }) {
    const dateStr = date || getLocalDateString();
    const day = this.ensureDay(dateStr);
    const entry = {
      id: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startTime: startTime || getLocalTimeString(),
      endTime: endTime || '',
      mood,
      moodTags: Array.isArray(moodTags) && moodTags.length > 0 ? moodTags : [mood],
      energy: Number(energy) || 3,
      category,
      note: note.trim()
    };
    day.checkIns.push(entry);
    day.checkIns.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    this.saveNow();
    return entry;
  }

  incrementMetric({ date, metric, delta = 1 }) {
    const dateStr = date || getLocalDateString();
    const day = this.ensureDay(dateStr);
    if (!day.metrics) day.metrics = {};
    const current = Number(day.metrics[metric] || 0);
    day.metrics[metric] = Math.max(0, current + Number(delta));
    this.saveNow();
    return day.metrics;
  }

  addTodo({ title, list = 'today', category = 'other', priority = 'medium', notes = '' }) {
    const todo = {
      id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      list,
      category,
      priority,
      completed: false,
      notes,
      createdAt: new Date().toISOString()
    };
    this.data.todos = [todo, ...(this.data.todos || [])];
    this.saveNow();
    return todo;
  }

  getTodaySummary(dateStr = getLocalDateString()) {
    const day = this.ensureDay(dateStr);
    const totalsByCategory = {};
    let focusSec = 0;
    let distractionSec = 0;
    const productiveCategories = new Set(
      (this.data.categoryRules || []).filter((r) => r.productive).map((r) => r.category)
    );

    for (const ev of day.activityEvents || []) {
      const sec = Number(ev.durationSec || 0);
      totalsByCategory[ev.category] = (totalsByCategory[ev.category] || 0) + sec;
      if (productiveCategories.has(ev.category)) focusSec += sec;
      if (ev.category === 'distraction') distractionSec += sec;
    }

    return {
      date: dateStr,
      primaryTopic: day.primaryTopic || '',
      metrics: day.metrics || {},
      habitsCompleted: day.habitsCompleted || [],
      checkInsCount: (day.checkIns || []).length,
      lastCheckIn: day.checkIns?.length ? day.checkIns[day.checkIns.length - 1] : null,
      focusMinutes: Math.round(focusSec / 60),
      distractionMinutes: Math.round(distractionSec / 60),
      totalsByCategory,
      currentActivity: this.currentActivity,
      dailyTargets: this.data.goals?.dailyTargets || {}
    };
  }

  getMarkdown() {
    return exportToMarkdown(this.data);
  }
}
