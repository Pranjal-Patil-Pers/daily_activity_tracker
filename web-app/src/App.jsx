import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Calendar, Activity, BarChart3, ListTodo, Settings, Cloud, RefreshCw, Sparkles,
  CheckCircle2, AlertCircle, Database, Zap, Share2, Eye, Upload, ChevronLeft, ChevronRight
} from 'lucide-react';
import { createEmptyDay, getLocalDateString } from './data/defaultSeed.js';
import {
  fetchFromDaemon,
  fetchDaemonHealth,
  saveToDaemon,
  loadLocalFallback,
  saveLocalFallback,
  hasGoogleToken,
  getSavedGoogleClientId,
  saveGoogleClientId,
  getSavedAppsScriptConfig,
  saveAppsScriptConfig,
  pullFromAppsScriptBridge,
  pushToAppsScriptBridge,
  requestGoogleDriveToken,
  pushToGoogleDrive,
  pullFromGoogleDrive,
  publishSharedSnapshot,
  fetchSharedSnapshot
} from './services/storageService.js';
import TodayView from './components/TodayView.jsx';
import AlignmentView from './components/AlignmentView.jsx';
import ReportsView from './components/ReportsView.jsx';
import TodosView from './components/TodosView.jsx';
import SqlCoachView from './components/SqlCoachView.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import QuickCaptureModal from './components/QuickCaptureModal.jsx';
import ShareModal from './components/ShareModal.jsx';

const NAV_TABS = [
  { id: 'today', label: 'Today & Check-Ins', shortLabel: 'Today', icon: Calendar, dateScoped: true },
  { id: 'todos', label: 'To-Do & Ideas', shortLabel: 'To-Do', icon: ListTodo, dateScoped: false },
  { id: 'sql_coach', label: 'SQL Coach', shortLabel: 'SQL', icon: Database, dateScoped: false },
  { id: 'alignment', label: 'Activity Alignment', shortLabel: 'Alignment', icon: Activity, dateScoped: true },
  { id: 'reports', label: 'Goal Reports', shortLabel: 'Reports', icon: BarChart3, dateScoped: false }
];

function shiftDateString(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return getLocalDateString(dt);
}

function parseShareParams() {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash || '';
  let shareId = params.get('share') || '';
  if (!shareId && hash.startsWith('#share=')) {
    shareId = decodeURIComponent(hash.slice('#share='.length));
  }
  return {
    isReadOnly: Boolean(shareId),
    shareId,
    owner: params.get('owner') || '',
    apiKey: params.get('k') || '',
    clientId: params.get('cid') || ''
  };
}

export default function App() {
  const shareParams = useMemo(() => parseShareParams(), []);
  const readOnly = shareParams.isReadOnly;

  const [data, setData] = useState(() => loadLocalFallback());
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = sessionStorage.getItem('daypulse_active_tab');
      if (saved && NAV_TABS.some((t) => t.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'today';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('daypulse_active_tab', activeTab);
    } catch {
      // ignore
    }
  }, [activeTab]);
  const [selectedDate, setSelectedDate] = useState(() => {
    const initial = loadLocalFallback();
    const today = getLocalDateString();
    if (initial.days?.[today]) return today;
    const keys = Object.keys(initial.days || {}).sort();
    return keys[keys.length - 1] || today;
  });
  const [daemonOnline, setDaemonOnline] = useState(false);
  const [daemonChecked, setDaemonChecked] = useState(false);
  const [daemonHealth, setDaemonHealth] = useState(null);
  const [cloudBridgeSyncedAt, setCloudBridgeSyncedAt] = useState(null);
  const webPushTimerRef = useRef(null);
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const [showSettings, setShowSettings] = useState(false);
  const [showQuickCapture, setShowQuickCapture] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [driveStatus, setDriveStatus] = useState(null);
  const [driveActionState, setDriveActionState] = useState({ push: 'idle', pull: 'idle' });
  const [driveBusy, setDriveBusy] = useState(false);

  // Read-only friend viewer state
  const [shareLoading, setShareLoading] = useState(readOnly);
  const [shareError, setShareError] = useState('');
  const [shareNeedsAuth, setShareNeedsAuth] = useState(false);

  const showToast = useCallback((text, type = 'info', durationMs = 4000) => {
    setDriveStatus({ text, type });
    setTimeout(() => {
      setDriveStatus((curr) => (curr?.text === text ? null : curr));
    }, durationMs);
  }, []);

  // Load friend's read-only shared dashboard when ?share=<fileId> is present
  const loadSharedDashboard = useCallback(
    async (useGoogleAuth = false) => {
      if (!readOnly) return;
      setShareLoading(true);
      setShareError('');
      setShareNeedsAuth(false);
      try {
        const snapshot = await fetchSharedSnapshot({
          fileId: shareParams.shareId,
          apiKey: shareParams.apiKey,
          useGoogleAuth,
          clientId: shareParams.clientId || getSavedGoogleClientId()
        });
        if (snapshot && snapshot.days) {
          setData(snapshot);
          const dates = Object.keys(snapshot.days).sort();
          if (dates.length > 0) {
            const today = getLocalDateString();
            setSelectedDate(snapshot.days[today] ? today : dates[dates.length - 1]);
          }
        }
      } catch (err) {
        if (err.message === 'NEEDS_AUTH_OR_KEY') {
          setShareNeedsAuth(true);
        } else {
          setShareError(err.message);
        }
      } finally {
        setShareLoading(false);
      }
    },
    [readOnly, shareParams]
  );

  useEffect(() => {
    if (readOnly) {
      loadSharedDashboard(false);
    }
  }, [readOnly, loadSharedDashboard]);

  // Global Cmd+K / Ctrl+K shortcut for zero-friction Brain Dump Capture
  useEffect(() => {
    if (readOnly) return;
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowQuickCapture((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readOnly]);

  // Initial load & live polling from local Mac/Windows daemon (disabled in read-only mode)
  useEffect(() => {
    if (readOnly) return;
    let active = true;
    async function syncFromDaemon() {
      const [remote, health] = await Promise.all([fetchFromDaemon(), fetchDaemonHealth()]);
      if (!active) return;
      if (remote && remote.days) {
        setData(remote);
        saveLocalFallback(remote);
        if (remote.syncConfig?.appsScriptSyncUrl || remote.syncConfig?.appsScriptSyncToken) {
          saveAppsScriptConfig(remote.syncConfig.appsScriptSyncUrl, remote.syncConfig.appsScriptSyncToken);
        }
        setDaemonOnline(true);
      } else {
        setDaemonOnline(false);
      }
      setDaemonHealth(health);
      setDaemonChecked(true);
    }
    syncFromDaemon();
    const interval = setInterval(async () => {
      const [remote, health] = await Promise.all([fetchFromDaemon(), fetchDaemonHealth()]);
      if (!active) return;
      if (remote && remote.days) {
        // Merge live activityEvents (union by id so Drive-pulled cross-device events are never clobbered) & new todos
        setData((prev) => {
          const mergedDays = { ...(prev.days || {}) };
          for (const [dKey, rDay] of Object.entries(remote.days)) {
            if (mergedDays[dKey]) {
              const byId = new Map();
              for (const ev of mergedDays[dKey].activityEvents || []) {
                byId.set(ev.id || `${ev.source}-${ev.startTime}-${ev.app}`, ev);
              }
              for (const ev of rDay.activityEvents || []) {
                byId.set(ev.id || `${ev.source}-${ev.startTime}-${ev.app}`, ev);
              }
              const combinedEvents = Array.from(byId.values()).sort(
                (a, b) => new Date(a.startTime) - new Date(b.startTime)
              );
              mergedDays[dKey] = {
                ...mergedDays[dKey],
                ...(rDay.phoneStats ? { phoneStats: rDay.phoneStats } : {}),
                activityEvents: combinedEvents
              };
            } else {
              mergedDays[dKey] = rDay;
            }
          }
          // Also pull in any new tasks added via CLI / Agent skill / Mac widget
          const prevTodoIds = new Set((prev.todos || []).map((t) => t.id));
          const extraTodos = (remote.todos || []).filter((t) => !prevTodoIds.has(t.id));
          return {
            ...prev,
            days: mergedDays,
            todos: extraTodos.length > 0 ? [...extraTodos, ...(prev.todos || [])] : prev.todos
          };
        });
      }
      setDaemonHealth(health);
      setDaemonOnline(Boolean(health?.ok));
    }, 10000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [readOnly]);

  const persistData = useCallback(
    async (nextData) => {
      if (readOnly) return;
      const stamped = { ...nextData, updatedAt: new Date().toISOString() };
      if (stamped.syncConfig?.googleClientId) {
        saveGoogleClientId(stamped.syncConfig.googleClientId);
      }
      if (stamped.syncConfig?.appsScriptSyncUrl || stamped.syncConfig?.appsScriptSyncToken) {
        saveAppsScriptConfig(stamped.syncConfig.appsScriptSyncUrl, stamped.syncConfig.appsScriptSyncToken);
      }
      setData(stamped);
      saveLocalFallback(stamped);
      const saved = await saveToDaemon(stamped);
      if (saved) {
        setDaemonOnline(true);
      } else {
        // Standalone PWA (e.g. phone browser github.io): auto-push edits to device-web.json via Apps Script!
        const bridge = getSavedAppsScriptConfig(stamped.syncConfig);
        if (bridge.configured) {
          if (webPushTimerRef.current) clearTimeout(webPushTimerRef.current);
          webPushTimerRef.current = setTimeout(() => {
            pushToAppsScriptBridge(dataRef.current)
              .then(() => setCloudBridgeSyncedAt(new Date().toISOString()))
              .catch(() => {});
          }, 1500);
        }
      }
    },
    [readOnly]
  );

  // Automatic background pull via Apps Script Cloud Bridge in Standalone PWA mode (Phone browser github.io)
  const runWebCloudPull = useCallback(
    async ({ forceAll = false, silent = true } = {}) => {
      if (readOnly || daemonOnline) return false;
      const bridge = getSavedAppsScriptConfig(dataRef.current?.syncConfig);
      if (!bridge.configured) return false;
      try {
        const res = await pullFromAppsScriptBridge(dataRef.current, { forceAll });
        setCloudBridgeSyncedAt(new Date().toISOString());
        if (res.changed && res.data) {
          setData(res.data);
          saveLocalFallback(res.data);
        }
        return true;
      } catch (err) {
        if (!silent) showToast(`Cloud Sync error: ${err.message}`, 'error', 5000);
        return false;
      }
    },
    [readOnly, daemonOnline, showToast]
  );

  useEffect(() => {
    if (readOnly || !daemonChecked || daemonOnline) return;
    const bridge = getSavedAppsScriptConfig(dataRef.current?.syncConfig);
    if (!bridge.configured) return;

    runWebCloudPull({ forceAll: true, silent: true });
    const timer = setInterval(() => {
      runWebCloudPull({ forceAll: false, silent: true });
    }, 60000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        runWebCloudPull({ forceAll: false, silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [readOnly, daemonChecked, daemonOnline, runWebCloudPull, data.syncConfig?.appsScriptSyncUrl, data.syncConfig?.appsScriptSyncToken]);

  // Removed obsolete Android Companion URL-hash import handler

  const ensureDateSelected = (dateStr) => {
    if (!readOnly && !data.days?.[dateStr]) {
      persistData({
        ...data,
        days: {
          ...data.days,
          [dateStr]: createEmptyDay(dateStr)
        }
      });
    }
    setSelectedDate(dateStr);
  };

  const handleUpdateDay = (dateStr, updater) => {
    if (readOnly) return;
    const currentDay = data.days?.[dateStr] || createEmptyDay(dateStr);
    const updatedDay = updater(currentDay);
    persistData({
      ...data,
      days: {
        ...data.days,
        [dateStr]: updatedDay
      }
    });
  };

  const handleUpdateTodos = (nextTodos) => {
    if (readOnly) return;
    persistData({ ...data, todos: nextTodos });
  };

  const handleQuickAddTodo = (item) => {
    if (readOnly) return;
    persistData({ ...data, todos: [item, ...(data.todos || [])] });
    showToast(`Added "${item.title}" to ${item.list}!`, 'success', 3500);
  };

  const handleUpdateSqlPlan = (nextPlan) => {
    if (readOnly) return;
    persistData({ ...data, sqlStudyPlan: nextPlan });
  };

  const handleMarkSqlProblemSolved = (problem, isNowSolved) => {
    if (readOnly) return;
    handleUpdateDay(selectedDate, (d) => {
      const m = d.metrics || {};
      const nextCount = Math.max(0, Number(m.sqlProblems || 0) + (isNowSolved ? 1 : -1));
      const tag = `${problem.code} (${problem.title})`;
      let nextNote = m.sqlNote || '';
      if (isNowSolved && !nextNote.includes(problem.code)) {
        nextNote = nextNote ? `${nextNote}; ${tag}` : tag;
      }
      return {
        ...d,
        metrics: { ...m, sqlProblems: nextCount, sqlNote: nextNote }
      };
    });
  };

  const handleRetagEvent = (dateStr, eventId, newCategory) => {
    if (readOnly) return;
    handleUpdateDay(dateStr, (d) => ({
      ...d,
      activityEvents: (d.activityEvents || []).map((ev) =>
        ev.id === eventId ? { ...ev, category: newCategory } : ev
      )
    }));
  };

  const handleRetagTarget = (targetKey, newCategory) => {
    if (readOnly) return;
    const normalized = String(targetKey || '').trim().toLowerCase();
    if (!normalized) return;

    const updatedDays = {};
    for (const [dKey, day] of Object.entries(data.days || {})) {
      updatedDays[dKey] = {
        ...day,
        activityEvents: (day.activityEvents || []).map((ev) => {
          const evKey = (ev.domain || ev.app || '').toLowerCase();
          return evKey === normalized ? { ...ev, category: newCategory } : ev;
        })
      };
    }

    const updatedRules = (data.categoryRules || []).map((rule) => {
      const cleaned = (rule.patterns || []).filter((p) => p.toLowerCase() !== normalized);
      if (rule.category === newCategory) {
        return { ...rule, patterns: [normalized, ...cleaned] };
      }
      return { ...rule, patterns: cleaned };
    });

    persistData({
      ...data,
      days: updatedDays,
      categoryRules: updatedRules
    });
  };

  const handleDrivePush = async () => {
    if (readOnly) return;

    // In standalone PWA mode (e.g. Phone Chrome on github.io), use Apps Script Cloud Bridge first — zero OAuth popup!
    const bridge = getSavedAppsScriptConfig(data.syncConfig);
    if (!daemonOnline && bridge.configured) {
      setDriveBusy(true);
      setDriveActionState((s) => ({ ...s, push: 'loading' }));
      showToast('Syncing with Mac, Windows & Pixel...', 'info', 8000);
      try {
        const pulled = await pullFromAppsScriptBridge(data, { forceAll: true });
        const merged = pulled.data || data;
        setData(merged);
        saveLocalFallback(merged);
        await pushToAppsScriptBridge(merged);
        setCloudBridgeSyncedAt(new Date().toISOString());
        setDriveActionState((s) => ({ ...s, push: 'success' }));
        showToast('Synced live with Mac, Windows & Pixel!', 'success', 4000);
        setTimeout(() => setDriveActionState((s) => ({ ...s, push: 'idle' })), 3500);
      } catch (err) {
        setDriveActionState((s) => ({ ...s, push: 'error' }));
        showToast(err.message, 'error', 5500);
        setTimeout(() => setDriveActionState((s) => ({ ...s, push: 'idle' })), 4000);
      } finally {
        setDriveBusy(false);
      }
      return;
    }

    const clientId = getSavedGoogleClientId(data.syncConfig?.googleClientId);
    if (!clientId) {
      setShowSettings(true);
      showToast('Paste your Google OAuth Client ID in Settings and click Save Settings first.', 'error', 5000);
      return;
    }
    setDriveBusy(true);
    setDriveActionState((s) => ({ ...s, push: 'loading' }));
    showToast('Merging & syncing to Google Drive...', 'info', 8000);
    try {
      if (!hasGoogleToken()) {
        await requestGoogleDriveToken(clientId);
      }
      const synced = await pushToGoogleDrive(data);
      await persistData(synced);
      setDriveActionState((s) => ({ ...s, push: 'success' }));
      showToast('Merged & synced to Google Drive!', 'success', 4500);
      setTimeout(() => setDriveActionState((s) => ({ ...s, push: 'idle' })), 4000);
    } catch (err) {
      setDriveActionState((s) => ({ ...s, push: 'error' }));
      showToast(err.message, 'error', 5500);
      setTimeout(() => setDriveActionState((s) => ({ ...s, push: 'idle' })), 4000);
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDrivePull = async () => {
    if (readOnly) return;
    const clientId = getSavedGoogleClientId(data.syncConfig?.googleClientId);
    if (!clientId) {
      setShowSettings(true);
      showToast('Paste your Google OAuth Client ID in Settings and click Save Settings first.', 'error', 5000);
      return;
    }
    setDriveBusy(true);
    setDriveActionState((s) => ({ ...s, pull: 'loading' }));
    showToast('Pulling & merging latest multi-device data...', 'info', 8000);
    try {
      if (!hasGoogleToken()) {
        await requestGoogleDriveToken(clientId);
      }
      const merged = await pullFromGoogleDrive(data);
      await persistData({
        ...merged,
        syncConfig: { ...(merged.syncConfig || {}), googleClientId: clientId }
      });
      setDriveActionState((s) => ({ ...s, pull: 'success' }));
      showToast('Pulled & merged multi-device data from Google Drive!', 'success', 4500);
      setTimeout(() => setDriveActionState((s) => ({ ...s, pull: 'idle' })), 4000);
    } catch (err) {
      setDriveActionState((s) => ({ ...s, pull: 'error' }));
      showToast(err.message, 'error', 5500);
      setTimeout(() => setDriveActionState((s) => ({ ...s, pull: 'idle' })), 4000);
    } finally {
      setDriveBusy(false);
    }
  };

  const handlePublishShare = async (ownerName) => {
    if (readOnly) return;
    const clientId = getSavedGoogleClientId(data.syncConfig?.googleClientId);
    if (!clientId) {
      setShowShareModal(false);
      setShowSettings(true);
      showToast('Add your Google OAuth Client ID in Settings first to publish a Drive share link.', 'error', 5000);
      return;
    }
    setDriveBusy(true);
    showToast('Publishing read-only accountability snapshot to Google Drive...', 'info', 8000);
    try {
      if (!hasGoogleToken()) {
        await requestGoogleDriveToken(clientId);
      }
      const dataWithOwner = {
        ...data,
        profile: { ...(data.profile || {}), name: ownerName || data.profile?.name || '' }
      };
      const { updatedData } = await publishSharedSnapshot(dataWithOwner);
      await persistData(updatedData);
      showToast('Read-only accountability link is live!', 'success', 4500);
    } catch (err) {
      showToast(err.message, 'error', 5500);
    } finally {
      setDriveBusy(false);
    }
  };

  const handleLoadLocalSnapshotFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && parsed.days) {
          setData(parsed);
          setShareNeedsAuth(false);
          setShareError('');
          const dates = Object.keys(parsed.days).sort();
          if (dates.length > 0) setSelectedDate(dates[dates.length - 1]);
        }
      } catch {
        setShareError('Invalid DayPulse snapshot JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const handleSaveSettings = async (nextData) => {
    await persistData(nextData);
    showToast('Settings saved!', 'success', 3500);
  };

  const currentDay = data.days?.[selectedDate] || createEmptyDay(selectedDate);
  const safeData = data.days?.[selectedDate]
    ? data
    : { ...data, days: { ...data.days, [selectedDate]: currentDay } };

  const availableDates = Object.keys(safeData.days || {}).sort().reverse();
  const displayOwner = shareParams.owner || data.profile?.name || 'Friend';
  const activeTabMeta = NAV_TABS.find((t) => t.id === activeTab) || NAV_TABS[0];
  const isDateScopedTab = activeTabMeta.dateScoped;
  const openTodayTodosCount = (safeData.todos || []).filter((t) => t.list === 'today' && !t.completed).length;
  const todayStr = getLocalDateString();

  return (
    <div className="min-h-screen bg-[#0b0d14] text-slate-100">
      {/* Read-Only Accountability Banner for Shared View */}
      {readOnly && (
        <div className="bg-emerald-950/90 border-b border-emerald-500/40 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Viewing <strong>{displayOwner}&apos;s DayPulse</strong> — Read-Only Accountability Mode
                {data.updatedAt ? ` · Last synced ${new Date(data.updatedAt).toLocaleString()}` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadSharedDashboard(!shareParams.apiKey)}
                className="inline-flex items-center gap-1 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-2.5 py-1 rounded-lg text-emerald-100 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${shareLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#0b0d14]/85 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white leading-tight">DayPulse</h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span
                  className={`w-2 h-2 rounded-full ${
                    readOnly
                      ? 'bg-emerald-400'
                      : daemonOnline || getSavedAppsScriptConfig(data.syncConfig).configured
                      ? 'bg-emerald-400'
                      : 'bg-slate-600'
                  }`}
                />
                <span>
                  {readOnly
                    ? 'Accountability Read-Only'
                    : daemonOnline
                    ? `${daemonHealth?.platform === 'win32' ? 'Windows' : 'Mac'} Tracker Live${
                        daemonHealth?.driveMirror?.active ? ' · Drive Auto-Sync' : ''
                      }`
                    : getSavedAppsScriptConfig(data.syncConfig).configured
                    ? `Cloud Auto-Sync Live${cloudBridgeSyncedAt ? '' : ' · Syncing...'}`
                    : 'Standalone / PWA Mode'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Zero-Friction Brain Dump Button */}
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowQuickCapture(true)}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium px-3 py-1.5 rounded-xl shadow-md shadow-indigo-900/40 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                title="Voice or text brain dump (⌘K / Ctrl+K)"
                aria-label="Open Voice or Text Brain Dump"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Brain Dump</span>
                <kbd className="hidden md:inline text-[10px] bg-indigo-500/50 px-1.5 py-0.5 rounded font-mono">⌘K</kbd>
              </button>
            )}

            {!readOnly && (
              <>
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="inline-flex items-center gap-1.5 bg-[#131722] hover:bg-slate-800 border border-slate-700 text-xs text-emerald-300 px-2.5 py-1.5 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  title="Share Read-Only Accountability Dashboard with a Friend"
                  aria-label="Share Dashboard"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Share</span>
                </button>

                <button
                  type="button"
                  onClick={handleDrivePush}
                  disabled={driveBusy}
                  className="inline-flex items-center gap-1.5 bg-[#131722] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 px-2.5 py-1.5 rounded-xl transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  title="Merge & Sync JSON + Markdown Log to Google Drive"
                  aria-label="Sync with Google Drive"
                >
                  {driveBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  <span className="hidden sm:inline">Drive Sync</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="p-2 rounded-xl bg-[#131722] hover:bg-slate-800 border border-slate-700 text-slate-300 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  title="Settings, Gemini AI & Google Drive Configuration"
                  aria-label="Open Settings"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Desktop Sub-Nav Tabs + Contextual Date Controls (only on date-scoped tabs) */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3 flex flex-wrap items-center justify-between gap-3">
          <nav
            role="tablist"
            aria-label="Primary dashboard sections"
            className="hidden sm:flex items-center gap-1 bg-[#131722] p-1 rounded-xl border border-slate-800 overflow-x-auto"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.id === 'todos' && openTodayTodosCount > 0 && (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                        active ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {openTodayTodosCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {isDateScopedTab && (
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
              <div className="inline-flex items-center bg-[#131722] border border-slate-800 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => ensureDateSelected(shiftDateString(selectedDate, -1))}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
                  title="Previous day"
                  aria-label="Previous day"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && ensureDateSelected(e.target.value)}
                  aria-label="Select date"
                  className="bg-transparent px-1.5 py-0.5 text-xs font-mono text-slate-200 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => ensureDateSelected(shiftDateString(selectedDate, 1))}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
                  title="Next day"
                  aria-label="Next day"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {selectedDate !== todayStr && (
                <button
                  type="button"
                  onClick={() => ensureDateSelected(todayStr)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-500/30 transition cursor-pointer"
                >
                  Today
                </button>
              )}
              <div className="hidden lg:flex items-center gap-1">
                {availableDates.slice(0, 3).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer ${
                      d === selectedDate
                        ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                        : 'bg-[#131722] border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {d.slice(5)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Floating Toast Notification */}
      {driveStatus && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 sm:bottom-5 right-5 left-5 sm:left-auto z-[60] flex justify-end pointer-events-none"
        >
          <div
            className={`pointer-events-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border shadow-xl backdrop-blur-md text-xs font-medium ${
              driveStatus.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
                : driveStatus.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
                : 'bg-[#131722]/95 border-indigo-500/50 text-indigo-200'
            }`}
          >
            {driveStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : driveStatus.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <RefreshCw className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
            )}
            <span>{driveStatus.text}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24 sm:pb-8">
        {readOnly && (shareNeedsAuth || shareError) ? (
          <div className="max-w-lg mx-auto bg-[#131722] border border-slate-800 rounded-2xl p-6 text-center space-y-4 my-10">
            <Eye className="w-8 h-8 text-emerald-400 mx-auto" />
            <h2 className="text-base font-semibold text-white">
              Open {displayOwner}&apos;s Accountability Dashboard
            </h2>
            {shareError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg p-2.5">
                {shareError}
              </p>
            )}
            <p className="text-xs text-slate-400">
              Sign in with Google (read-only) to fetch the latest snapshot from Drive, or open a downloaded snapshot JSON file.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {(shareParams.clientId || getSavedGoogleClientId()) && (
                <button
                  type="button"
                  onClick={() => loadSharedDashboard(true)}
                  className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                >
                  <Cloud className="w-4 h-4" />
                  Sign in with Google (Read-Only)
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 px-4 py-2.5 rounded-xl cursor-pointer">
                <Upload className="w-4 h-4" />
                Load Snapshot .json
                <input type="file" accept="application/json" onChange={handleLoadLocalSnapshotFile} className="hidden" />
              </label>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'today' && (
              <TodayView
                data={safeData}
                selectedDate={selectedDate}
                onUpdateDay={handleUpdateDay}
                readOnly={readOnly}
              />
            )}
            {activeTab === 'sql_coach' && (
              <SqlCoachView
                data={safeData}
                selectedDate={selectedDate}
                onUpdateSqlPlan={handleUpdateSqlPlan}
                onMarkSqlProblemSolved={handleMarkSqlProblemSolved}
                readOnly={readOnly}
              />
            )}
            {activeTab === 'alignment' && (
              <AlignmentView
                data={safeData}
                selectedDate={selectedDate}
                daemonHealth={daemonHealth}
                onRetagTarget={handleRetagTarget}
                onRetagEvent={(eventId, cat) => handleRetagEvent(selectedDate, eventId, cat)}
                readOnly={readOnly}
              />
            )}
            {activeTab === 'reports' && <ReportsView data={safeData} />}
            {activeTab === 'todos' && (
              <TodosView
                data={safeData}
                onUpdateTodos={handleUpdateTodos}
                readOnly={readOnly}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        role="tablist"
        aria-label="Mobile dashboard navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0b0d14]/95 backdrop-blur-md border-t border-slate-800 px-2 py-1.5 flex items-center justify-around"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10px] font-medium transition cursor-pointer ${
                active ? 'text-indigo-400 bg-indigo-500/10' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.shortLabel}</span>
              {tab.id === 'todos' && openTodayTodosCount > 0 && (
                <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-white text-[9px] font-mono flex items-center justify-center">
                  {openTodayTodosCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {!readOnly && showQuickCapture && (
        <QuickCaptureModal
          data={safeData}
          onAddTodo={handleQuickAddTodo}
          onClose={() => setShowQuickCapture(false)}
        />
      )}

      {!readOnly && showShareModal && (
        <ShareModal
          data={safeData}
          onPublishShare={handlePublishShare}
          onUpdateProfileName={(name) =>
            persistData({ ...safeData, profile: { ...(safeData.profile || {}), name } })
          }
          onClose={() => setShowShareModal(false)}
          busy={driveBusy}
        />
      )}

      {!readOnly && showSettings && (
        <SettingsModal
          data={safeData}
          onSaveData={handleSaveSettings}
          onClose={() => setShowSettings(false)}
          onDrivePush={handleDrivePush}
          onDrivePull={handleDrivePull}
          driveBusy={driveBusy}
          driveActionState={driveActionState}
        />
      )}
    </div>
  );
}
