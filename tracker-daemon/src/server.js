import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DayPulseStore, getLocalDateString } from './store.js';
import { startMacWatcher } from './macosWatcher.js';
import { startWindowsWatcher } from './windowsWatcher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.DAYPULSE_PORT || 43210);
const HOST = process.env.DAYPULSE_HOST || '127.0.0.1';
const WEB_DIST = path.resolve(__dirname, '../../web-app/dist');

const store = new DayPulseStore();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, status, obj) {
  setCors(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(WEB_DIST)) {
    return sendJson(res, 200, {
      service: 'DayPulse Tracker Daemon',
      status: 'running',
      message: 'API is active. Build web-app or run Vite dev server to view dashboard.'
    });
  }

  let filePath = path.join(WEB_DIST, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(WEB_DIST)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(WEB_DIST, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    setCors(res);
    res.writeHead(204);
    return res.end();
  }

  const parsedUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'daypulse-daemon',
        platform: process.platform,
        hostname: os.hostname(),
        today: getLocalDateString(),
        currentActivity: store.currentActivity,
        driveMirror: store.driveMirror.getStatus(store.data),
        updatedAt: store.data.updatedAt
      });
    }

    if (pathname === '/api/data' && req.method === 'GET') {
      return sendJson(res, 200, store.data);
    }

    if (pathname === '/api/data' && req.method === 'PUT') {
      const body = await readBody(req);
      const updated = store.replaceAll(body);
      return sendJson(res, 200, { ok: true, updatedAt: updated.updatedAt });
    }

    if (pathname === '/api/summary/today' && req.method === 'GET') {
      const dateParam = parsedUrl.searchParams.get('date') || getLocalDateString();
      return sendJson(res, 200, store.getTodaySummary(dateParam));
    }

    if (pathname === '/api/heartbeat/browser' && req.method === 'POST') {
      const body = await readBody(req);
      const activity = store.recordHeartbeat({ ...body, source: 'chrome' });
      return sendJson(res, 200, { ok: true, activity });
    }

    if (pathname === '/api/heartbeat/macos' && req.method === 'POST') {
      const body = await readBody(req);
      const activity = store.recordHeartbeat({ ...body, source: 'macos' });
      return sendJson(res, 200, { ok: true, activity });
    }

    if (pathname === '/api/heartbeat/windows' && req.method === 'POST') {
      const body = await readBody(req);
      const activity = store.recordHeartbeat({ ...body, source: 'windows' });
      return sendJson(res, 200, { ok: true, activity });
    }

    if (pathname === '/api/heartbeat/android' && req.method === 'POST') {
      const body = await readBody(req);
      const result = store.importAndroidEvents(body);
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (pathname === '/api/checkins' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.note || !body.note.trim()) {
        return sendJson(res, 400, { ok: false, error: 'Check-in note is required' });
      }
      const entry = store.addCheckIn(body);
      return sendJson(res, 201, { ok: true, entry });
    }

    if (pathname === '/api/metrics/increment' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.metric) {
        return sendJson(res, 400, { ok: false, error: 'metric name is required' });
      }
      const metrics = store.incrementMetric(body);
      return sendJson(res, 200, { ok: true, metrics });
    }

    if (pathname === '/api/todos' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.title || !body.title.trim()) {
        return sendJson(res, 400, { ok: false, error: 'Todo title is required' });
      }
      const todo = store.addTodo(body);
      return sendJson(res, 201, { ok: true, todo });
    }

    if (pathname === '/api/export/markdown' && req.method === 'GET') {
      setCors(res);
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
      return res.end(store.getMarkdown());
    }

    if (!pathname.startsWith('/api/')) {
      return serveStatic(req, res, pathname);
    }

    return sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

const watcher =
  process.platform === 'win32'
    ? startWindowsWatcher({
        intervalMs: 5000,
        onHeartbeat: (hb) => store.recordHeartbeat(hb)
      })
    : process.platform === 'darwin'
    ? startMacWatcher({
        intervalMs: 5000,
        onHeartbeat: (hb) => store.recordHeartbeat(hb)
      })
    : { stop() {} };

// Background Google Drive Desktop + direct HTTPS Apps Script Cloud Bridge peer sync
const mirrorTimer = setInterval(() => {
  try {
    store.syncWithDriveMirror();
  } catch (err) {
    console.error('[DayPulse] Drive mirror sync error:', err.message);
  }
  store.syncWithCloudBridge().catch((err) => {
    console.error('[DayPulse] Cloud bridge sync error:', err.message);
  });
}, 30000);

// Initial cloud bridge sync on startup (if configured)
setTimeout(() => {
  store.syncWithCloudBridge({ forceWrite: false }).catch(() => {});
}, 2500);

server.listen(PORT, HOST, () => {
  console.log(`[DayPulse] Tracker daemon running at http://${HOST}:${PORT}`);
  const modeLabel =
    process.platform === 'win32'
      ? 'Native Windows Win32 window + AFK watcher active (5s interval)'
      : process.platform === 'darwin'
      ? 'Native macOS window + AFK watcher active (5s interval)'
      : 'API & Chrome extension mode (no OS watcher on this platform)';
  console.log(`[DayPulse] ${modeLabel}`);
  const mirrorStatus = store.driveMirror.getStatus(store.data);
  if (mirrorStatus.active) {
    console.log(`[DayPulse] Auto-sync active: local=${mirrorStatus.path || 'none'}, cloudBridge=${mirrorStatus.cloudActive} (${mirrorStatus.deviceFile})`);
  }
});

function shutdown() {
  clearInterval(mirrorTimer);
  watcher.stop();
  store.saveNow({ forceMirror: true });
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
