#!/usr/bin/env node
/**
 * Imports historical macOS window, Chrome web, and AFK events from ActivityWatch
 * (either via live http://127.0.0.1:5600 API or directly from macOS SQLite DB)
 * into DayPulse's daypulse-data.json, auto-categorizing and deduplicating.
 *
 * Usage:
 *   node tracker-daemon/import-activitywatch.js [--days 14]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { categorizeActivity, extractDomain } from './src/categorizer.js';
import { getLocalDateString } from './src/store.js';
import { exportToMarkdown } from './src/markdownExporter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.resolve(__dirname, 'data/daypulse-data.json');
const MD_FILE = path.resolve(__dirname, 'data/Daily Activity & Habit Log.md');
const AW_API = 'http://127.0.0.1:5600/api/0';
const DAYPULSE_API = 'http://127.0.0.1:43210/api/data';

const daysArgIdx = process.argv.indexOf('--days');
const LOOKBACK_DAYS = daysArgIdx !== -1 ? Number(process.argv[daysArgIdx + 1]) || 14 : 14;
const cutoffMs = Date.now() - LOOKBACK_DAYS * 86400 * 1000;

async function fetchFromAwApi() {
  const res = await fetch(`${AW_API}/buckets/`);
  if (!res.ok) throw new Error(`AW API status ${res.status}`);
  const buckets = await res.json();
  const startIso = new Date(cutoffMs).toISOString();
  const all = [];

  for (const [bucketId, meta] of Object.entries(buckets)) {
    const type = meta.type || '';
    if (!['currentwindow', 'web.tab.current', 'afkstatus'].includes(type)) continue;
    const evRes = await fetch(`${AW_API}/buckets/${encodeURIComponent(bucketId)}/events?start=${encodeURIComponent(startIso)}&limit=10000`);
    if (!evRes.ok) continue;
    const events = await evRes.json();
    for (const ev of events) {
      all.push({ bucketId, type, timestamp: ev.timestamp, duration: ev.duration, data: ev.data || {} });
    }
  }
  return all;
}

function readFromAwSqlite() {
  const candidates = [
    path.join(os.homedir(), 'Library/Application Support/activitywatch/aw-server/peewee-sqlite.v2.db'),
    path.join(os.homedir(), 'Library/Application Support/activitywatch/aw-server-rust/sqlite.db')
  ];
  const dbPath = candidates.find((p) => fs.existsSync(p));
  if (!dbPath) {
    throw new Error(`No ActivityWatch SQLite DB found in:\n  ${candidates.join('\n  ')}`);
  }

  console.log(`[Import] Reading ActivityWatch SQLite DB: ${dbPath}`);
  const query = `
    SELECT b.id AS bucketId, b.type AS type, e.timestamp AS timestamp, e.duration AS duration, e.datastr AS datastr
    FROM eventmodel e
    JOIN bucketmodel b ON e.bucket_id = b.key
    WHERE b.type IN ('currentwindow', 'web.tab.current', 'afkstatus')
      AND e.duration >= 3
    ORDER BY e.timestamp ASC;
  `;
  const raw = execFileSync('sqlite3', ['-json', dbPath, query], { maxBuffer: 50 * 1024 * 1024 }).toString('utf8');
  if (!raw.trim()) return [];
  const rows = JSON.parse(raw);
  return rows
    .filter((r) => new Date(r.timestamp).getTime() >= cutoffMs)
    .map((r) => ({
      bucketId: r.bucketId,
      type: r.type,
      timestamp: r.timestamp,
      duration: Number(r.duration || 0),
      data: JSON.parse(r.datastr || '{}')
    }));
}

function normalizeAwEvent(rawEv, rules) {
  const startMs = new Date(rawEv.timestamp).getTime();
  const durationSec = Math.round(Number(rawEv.duration || 0));
  if (Number.isNaN(startMs) || durationSec < 3) return null;
  const endMs = startMs + durationSec * 1000;

  if (rawEv.type === 'afkstatus') {
    if (rawEv.data.status !== 'afk') return null;
    if (durationSec < 120) return null;
    return {
      id: `aw-afk-${startMs}`,
      source: 'macos',
      app: 'AFK',
      title: `Away from keyboard (${Math.round(durationSec / 60)}m)`,
      url: '',
      domain: '',
      category: 'breaks_movement',
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec
    };
  }

  if (rawEv.type === 'web.tab.current') {
    const url = rawEv.data.url || '';
    if (!url || url.startsWith('chrome://') || url.startsWith('chrome-extension://')) return null;
    const domain = extractDomain(url);
    const title = rawEv.data.title || domain;
    const category = categorizeActivity({ app: 'Google Chrome', title, url, domain }, rules);
    return {
      id: `aw-web-${startMs}-${Math.random().toString(36).slice(2, 5)}`,
      source: 'chrome',
      app: 'Google Chrome',
      title,
      url,
      domain,
      category,
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec
    };
  }

  // currentwindow
  let app = rawEv.data.app || 'Unknown';
  const title = rawEv.data.title || app;
  // Skip generic Chrome window events; web.tab.current provides exact URLs/domains
  if (app.toLowerCase().includes('chrome')) return null;
  if (app === 'Electron') app = 'Antigravity IDE';
  const category = categorizeActivity({ app, title, url: '', domain: '' }, rules);
  return {
    id: `aw-win-${startMs}-${Math.random().toString(36).slice(2, 5)}`,
    source: 'macos',
    app,
    title,
    url: '',
    domain: '',
    category,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec
  };
}

async function main() {
  if (!fs.existsSync(DATA_FILE)) {
    console.error(`DayPulse data file not found at ${DATA_FILE}. Start tracker-daemon once first.`);
    process.exit(1);
  }

  let rawEvents = [];
  try {
    rawEvents = await fetchFromAwApi();
    console.log(`[Import] Fetched ${rawEvents.length} events from ActivityWatch API (${AW_API}).`);
  } catch (err) {
    console.log(`[Import] ActivityWatch API not running (${err.message}), trying SQLite DB...`);
    rawEvents = readFromAwSqlite();
    console.log(`[Import] Read ${rawEvents.length} events from ActivityWatch SQLite DB.`);
  }

  if (rawEvents.length === 0) {
    console.log('[Import] No ActivityWatch events found in the last', LOOKBACK_DAYS, 'days.');
    return;
  }

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  const rules = data.categoryRules || [];
  const byDate = {};

  for (const r of rawEvents) {
    const norm = normalizeAwEvent(r, rules);
    if (!norm) continue;
    const dateStr = getLocalDateString(new Date(norm.startTime));
    if (!byDate[dateStr]) byDate[dateStr] = [];
    byDate[dateStr].push(norm);
  }

  let totalAdded = 0;
  for (const [dateStr, incoming] of Object.entries(byDate)) {
    if (!data.days[dateStr]) {
      data.days[dateStr] = {
        date: dateStr,
        status: 'completed',
        primaryTopic: '',
        wakeTime: '',
        firstFocusTime: '',
        metrics: { jobApplications: 0, sqlProblems: 0, sqlNote: '', dsaProblems: 0, dsaSolvedList: [], outreachAdmin: 0, outreachNote: '', habitsNote: '' },
        habitsCompleted: [],
        checkIns: [],
        activityEvents: []
      };
    }

    // Remove initial placeholder seed estimates on dates where real ActivityWatch data exists
    const existing = (data.days[dateStr].activityEvents || []).filter(
      (e) => !String(e.id || '').startsWith('act-seed-') && !String(e.id || '').startsWith('act-2026120')
    );

    const seen = new Set(existing.map((e) => `${e.startTime}|${e.app}|${e.domain}`));
    for (const ev of incoming) {
      const key = `${ev.startTime}|${ev.app}|${ev.domain}`;
      if (!seen.has(key)) {
        existing.push(ev);
        seen.add(key);
        totalAdded++;
      }
    }

    existing.sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
    data.days[dateStr].activityEvents = existing;
  }

  data.updatedAt = new Date().toISOString();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  fs.writeFileSync(MD_FILE, exportToMarkdown(data), 'utf8');
  console.log(`[Import] Imported ${totalAdded} real ActivityWatch events across ${Object.keys(byDate).length} day(s): ${Object.keys(byDate).sort().join(', ')}`);

  // Notify running DayPulse daemon so in-memory state updates immediately
  try {
    const putRes = await fetch(DAYPULSE_API, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (putRes.ok) {
      console.log('[Import] Synced imported history into running DayPulse daemon!');
    }
  } catch {
    console.log('[Import] Saved to disk (DayPulse daemon not currently running).');
  }
}

main().catch((err) => {
  console.error('[Import] Error:', err.message);
  process.exit(1);
});
