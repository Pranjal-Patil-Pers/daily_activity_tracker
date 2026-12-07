const DAEMON_URL = 'http://127.0.0.1:43210';

async function isTrackingEnabled() {
  const { paused } = await chrome.storage.local.get({ paused: false });
  return !paused;
}

async function sendActiveTabHeartbeat(explicitIntervalSec = null) {
  if (!(await isTrackingEnabled())) return;

  try {
    const idleState = await chrome.idle.queryState(120);
    if (idleState !== 'active') return;

    const windows = await chrome.windows.getAll({ populate: false });
    const focusedWin = windows.find((w) => w.focused);
    if (!focusedWin) return;

    const [activeTab] = await chrome.tabs.query({ active: true, windowId: focusedWin.id });
    if (!activeTab || !activeTab.url) return;
    if (activeTab.incognito) return;
    if (activeTab.url.startsWith('chrome://') || activeTab.url.startsWith('chrome-extension://')) return;

    let domain = '';
    try {
      domain = new URL(activeTab.url).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      domain = '';
    }

    const nowMs = Date.now();
    const { lastHeartbeatMs } = await chrome.storage.local.get({ lastHeartbeatMs: 0 });
    const elapsedSec = lastHeartbeatMs ? Math.round((nowMs - lastHeartbeatMs) / 1000) : 5;
    const intervalSec = explicitIntervalSec ?? Math.max(2, Math.min(35, elapsedSec));

    const res = await fetch(`${DAEMON_URL}/api/heartbeat/browser`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'chrome',
        app: 'Google Chrome',
        title: activeTab.title || domain,
        url: activeTab.url,
        domain,
        audible: Boolean(activeTab.audible),
        intervalSec
      })
    });

    if (res.ok) {
      const data = await res.json();
      await chrome.storage.local.set({
        lastConnected: true,
        lastActivity: data.activity,
        lastHeartbeatMs: nowMs,
        lastSyncAt: new Date().toISOString()
      });
    }
  } catch {
    await chrome.storage.local.set({ lastConnected: false });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('daypulse-heartbeat', { periodInMinutes: 0.5 });
  sendActiveTabHeartbeat(5);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('daypulse-heartbeat', { periodInMinutes: 0.5 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'daypulse-heartbeat') {
    sendActiveTabHeartbeat();
  }
});

chrome.tabs.onActivated.addListener(() => {
  sendActiveTabHeartbeat(3);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === 'complete' || changeInfo.title)) {
    sendActiveTabHeartbeat(3);
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) {
    sendActiveTabHeartbeat(3);
  }
});
