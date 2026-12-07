import React, { useEffect, useState, useCallback } from 'react';
import {
  Calendar, Activity, BarChart3, ListTodo, Settings, Cloud, RefreshCw, Sparkles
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
  requestGoogleDriveToken,
  pushToGoogleDrive,
  pullFromGoogleDrive
} from './services/storageService.js';
import TodayView from './components/TodayView.jsx';
import AlignmentView from './components/AlignmentView.jsx';
import ReportsView from './components/ReportsView.jsx';
import TodosView from './components/TodosView.jsx';
import SettingsModal from './components/SettingsModal.jsx';

const NAV_TABS = [
  { id: 'today', label: 'Today & Check-Ins', icon: Calendar },
  { id: 'alignment', label: 'Activity Alignment', icon: Activity },
  { id: 'reports', label: 'Goal Reports', icon: BarChart3 },
  { id: 'todos', label: 'To-Do & Ideas', icon: ListTodo }
];

export default function App() {
  const [data, setData] = useState(() => loadLocalFallback());
  const [activeTab, setActiveTab] = useState('today');
  const [selectedDate, setSelectedDate] = useState(() => {
    const initial = loadLocalFallback();
    const today = getLocalDateString();
    if (initial.days?.[today]) return today;
    const keys = Object.keys(initial.days || {}).sort();
    return keys[keys.length - 1] || today;
  });
  const [daemonOnline, setDaemonOnline] = useState(false);
  const [daemonHealth, setDaemonHealth] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [driveStatus, setDriveStatus] = useState('');
  const [driveBusy, setDriveBusy] = useState(false);

  // Initial load from local Mac daemon if running
  useEffect(() => {
    let active = true;
    async function syncFromDaemon() {
      const [remote, health] = await Promise.all([fetchFromDaemon(), fetchDaemonHealth()]);
      if (!active) return;
      if (remote && remote.days) {
        setData(remote);
        saveLocalFallback(remote);
        setDaemonOnline(true);
      } else {
        setDaemonOnline(false);
      }
      setDaemonHealth(health);
    }
    syncFromDaemon();
    const interval = setInterval(async () => {
      const [remote, health] = await Promise.all([fetchFromDaemon(), fetchDaemonHealth()]);
      if (!active) return;
      if (remote && remote.days) {
        // Merge only live activityEvents from daemon so in-progress user edits (todos/check-ins) are never clobbered
        setData((prev) => {
          const mergedDays = { ...(prev.days || {}) };
          for (const [dKey, rDay] of Object.entries(remote.days)) {
            if (mergedDays[dKey]) {
              mergedDays[dKey] = { ...mergedDays[dKey], activityEvents: rDay.activityEvents || [] };
            } else {
              mergedDays[dKey] = rDay;
            }
          }
          return { ...prev, days: mergedDays };
        });
      }
      setDaemonHealth(health);
      setDaemonOnline(Boolean(health?.ok));
    }, 10000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  const persistData = useCallback(async (nextData) => {
    const stamped = { ...nextData, updatedAt: new Date().toISOString() };
    if (stamped.syncConfig?.googleClientId) {
      saveGoogleClientId(stamped.syncConfig.googleClientId);
    }
    setData(stamped);
    saveLocalFallback(stamped);
    const saved = await saveToDaemon(stamped);
    if (saved) setDaemonOnline(true);
  }, []);

  const ensureDateSelected = (dateStr) => {
    if (!data.days?.[dateStr]) {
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
    persistData({ ...data, todos: nextTodos });
  };

  const handleDrivePush = async () => {
    const clientId = getSavedGoogleClientId(data.syncConfig?.googleClientId);
    if (!clientId) {
      setShowSettings(true);
      setDriveStatus('Paste your Google OAuth Client ID in Settings to connect Google Drive.');
      return;
    }
    setDriveBusy(true);
    setDriveStatus('Syncing to Google Drive...');
    try {
      if (!hasGoogleToken()) {
        await requestGoogleDriveToken(clientId);
      }
      const synced = await pushToGoogleDrive(data);
      await persistData(synced);
      setDriveStatus('Synced to Google Drive!');
    } catch (err) {
      setDriveStatus(err.message);
    } finally {
      setDriveBusy(false);
      setTimeout(() => setDriveStatus(''), 4500);
    }
  };

  const handleDrivePull = async () => {
    const clientId = getSavedGoogleClientId(data.syncConfig?.googleClientId);
    if (!clientId) {
      setShowSettings(true);
      setDriveStatus('Paste your Google OAuth Client ID in Settings to connect Google Drive.');
      return;
    }
    setDriveBusy(true);
    setDriveStatus('Pulling from Google Drive...');
    try {
      if (!hasGoogleToken()) {
        await requestGoogleDriveToken(clientId);
      }
      const remote = await pullFromGoogleDrive(data.syncConfig);
      await persistData({
        ...remote,
        syncConfig: { ...(remote.syncConfig || {}), googleClientId: clientId }
      });
      setDriveStatus('Loaded latest data from Google Drive!');
    } catch (err) {
      setDriveStatus(err.message);
    } finally {
      setDriveBusy(false);
      setTimeout(() => setDriveStatus(''), 4500);
    }
  };

  const currentDay = data.days?.[selectedDate] || createEmptyDay(selectedDate);
  const safeData = data.days?.[selectedDate]
    ? data
    : { ...data, days: { ...data.days, [selectedDate]: currentDay } };

  const availableDates = Object.keys(safeData.days || {}).sort().reverse();

  return (
    <div className="min-h-screen bg-[#0b0d14] text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#0b0d14]/85 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white leading-tight">DayPulse</h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className={`w-2 h-2 rounded-full ${daemonOnline ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                <span>{daemonOnline ? 'Mac Tracker Live' : 'Standalone / PWA Mode'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Date Picker */}
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => ensureDateSelected(e.target.value)}
              className="bg-[#131722] border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />

            {/* Quick Google Drive Sync Button */}
            <button
              onClick={handleDrivePush}
              disabled={driveBusy}
              className="inline-flex items-center gap-1.5 bg-[#131722] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 px-3 py-1.5 rounded-xl transition cursor-pointer"
              title="Sync JSON & Markdown Log to Google Drive"
            >
              {driveBusy ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-indigo-400" />
              )}
              <span className="hidden xs:inline">Drive Sync</span>
            </button>

            <button
              onClick={() => setShowSettings(true)}
              className="p-2 rounded-xl bg-[#131722] hover:bg-slate-800 border border-slate-700 text-slate-300 transition cursor-pointer"
              title="Settings & Google Drive Configuration"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Nav Tabs + Quick Date Pills */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3 flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-1 bg-[#131722] p-1 rounded-xl border border-slate-800">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {availableDates.slice(0, 5).map((d) => (
              <button
                key={d}
                onClick={() => setSelectedDate(d)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer ${
                  d === selectedDate
                    ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                    : 'bg-[#131722] border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Drive Sync Toast */}
      {driveStatus && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3">
          <div className="bg-indigo-500/15 border border-indigo-500/35 text-indigo-200 text-xs px-4 py-2 rounded-xl">
            {driveStatus}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'today' && (
          <TodayView data={safeData} selectedDate={selectedDate} onUpdateDay={handleUpdateDay} />
        )}
        {activeTab === 'alignment' && (
          <AlignmentView data={safeData} selectedDate={selectedDate} daemonHealth={daemonHealth} />
        )}
        {activeTab === 'reports' && <ReportsView data={safeData} />}
        {activeTab === 'todos' && <TodosView data={safeData} onUpdateTodos={handleUpdateTodos} />}
      </main>

      {showSettings && (
        <SettingsModal
          data={safeData}
          onSaveData={persistData}
          onClose={() => setShowSettings(false)}
          onDrivePush={handleDrivePush}
          onDrivePull={handleDrivePull}
          driveBusy={driveBusy}
        />
      )}
    </div>
  );
}
