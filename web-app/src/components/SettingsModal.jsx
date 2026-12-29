import React, { useState, useEffect } from 'react';
import { X, Cloud, Download, Upload, Save, Check, RefreshCw, Sparkles } from 'lucide-react';
import { getSavedGeminiApiKey, saveGeminiApiKey } from '../services/geminiService.js';
import {
  getSavedGoogleApiKey,
  saveGoogleApiKey,
  getSavedAppsScriptConfig,
  saveAppsScriptConfig
} from '../services/storageService.js';

export default function SettingsModal({
  data,
  onSaveData,
  onClose,
  onDrivePush,
  onDrivePull,
  driveBusy,
  driveActionState = { push: 'idle', pull: 'idle' }
}) {
  const [goals, setGoals] = useState(data.goals || {});
  const [profileName, setProfileName] = useState(data.profile?.name || '');
  const savedBridge = getSavedAppsScriptConfig(data.syncConfig);
  const [syncConfig, setSyncConfig] = useState({
    ...(data.syncConfig || {}),
    geminiApiKey: getSavedGeminiApiKey(data.syncConfig?.geminiApiKey),
    googleApiKey: getSavedGoogleApiKey(data.syncConfig?.googleApiKey),
    appsScriptSyncUrl: savedBridge.url,
    appsScriptSyncToken: savedBridge.token
  });
  const [habitsText, setHabitsText] = useState((data.goals?.defaultHabits || []).join('\n'));

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSave = (e) => {
    e.preventDefault();
    const cleanedHabits = habitsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    saveGeminiApiKey(syncConfig.geminiApiKey || '');
    saveGoogleApiKey(syncConfig.googleApiKey || '');
    saveAppsScriptConfig(syncConfig.appsScriptSyncUrl || '', syncConfig.appsScriptSyncToken || '');

    onSaveData({
      ...data,
      profile: {
        ...(data.profile || {}),
        name: profileName.trim()
      },
      goals: {
        ...goals,
        defaultHabits: cleanedHabits
      },
      syncConfig
    });
    onClose();
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'daypulse-data.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && parsed.days) {
          onSaveData(parsed);
          onClose();
        }
      } catch {
        alert('Invalid DayPulse JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const targets = goals.dailyTargets || {};

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings, Goals and Google Drive Sync"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-[#131722] border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <h2 className="text-base font-semibold text-white">Settings, Goals & Google Drive Sync</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-6">
          {/* AI Coach & Voice Capture (Gemini) */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              Gemini AI (Brain-Dump MCQ, SQL Plan Coach & Video Critique)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Gemini API Key (stored locally)</label>
                <input
                  type="password"
                  value={syncConfig.geminiApiKey || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, geminiApiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Your Display Name (for Friend Sharing)</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="e.g., Pranjal"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
          </section>

          {/* Google Drive Sync */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
              <Cloud className="w-4 h-4" />
              Google Drive Sync (Multi-Device Storage)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Google OAuth Client ID (Web PWA)</label>
                <input
                  type="text"
                  value={syncConfig.googleClientId || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, googleClientId: e.target.value })}
                  placeholder="xxxxx.apps.googleusercontent.com"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Google Drive Folder Name</label>
                <input
                  type="text"
                  value={syncConfig.driveFolderName || 'DayPulse Activity Tracker'}
                  onChange={(e) => setSyncConfig({ ...syncConfig, driveFolderName: e.target.value })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Existing Markdown File ID (Optional)</label>
                <input
                  type="text"
                  value={syncConfig.driveMarkdownFileId || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, driveMarkdownFileId: e.target.value })}
                  placeholder="Optional existing Google Drive file ID"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Mac / Windows Local Google Drive Mirror Path (Optional)</label>
                <input
                  type="text"
                  value={syncConfig.localDriveMirrorPath || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, localDriveMirrorPath: e.target.value })}
                  placeholder="/Users/<you>/Library/CloudStorage/GoogleDrive-... or G:\\My Drive\\DayPulse"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Apps Script Auto-Sync URL (Mac ↔ Windows ↔ Pixel)</label>
                <input
                  type="text"
                  value={syncConfig.appsScriptSyncUrl || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, appsScriptSyncUrl: e.target.value.trim() })}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Apps Script Secret Sync Token</label>
                <input
                  type="password"
                  value={syncConfig.appsScriptSyncToken || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, appsScriptSyncToken: e.target.value.trim() })}
                  placeholder="Same SYNC_TOKEN as in Code.gs"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Google Drive API Key (Optional — lets your friend view the read-only link with zero login)</label>
                <input
                  type="password"
                  value={syncConfig.googleApiKey || ''}
                  onChange={(e) => setSyncConfig({ ...syncConfig, googleApiKey: e.target.value })}
                  placeholder="AIzaSy... (restrict to Google Drive API in Cloud Console)"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={driveBusy}
                onClick={onDrivePush}
                className={`inline-flex items-center gap-1.5 border text-xs px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-60 ${
                  driveActionState.push === 'success'
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                    : driveActionState.push === 'error'
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                    : 'bg-indigo-600/20 hover:bg-indigo-600/30 border-indigo-500/40 text-indigo-200'
                }`}
              >
                {driveActionState.push === 'loading' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : driveActionState.push === 'success' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {driveActionState.push === 'loading'
                  ? 'Pushing...'
                  : driveActionState.push === 'success'
                  ? 'Pushed to Drive!'
                  : 'Push to Google Drive Now'}
              </button>
              <button
                type="button"
                disabled={driveBusy}
                onClick={onDrivePull}
                className={`inline-flex items-center gap-1.5 border text-xs px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-60 ${
                  driveActionState.pull === 'success'
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                    : driveActionState.pull === 'error'
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                }`}
              >
                {driveActionState.pull === 'loading' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : driveActionState.pull === 'success' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {driveActionState.pull === 'loading'
                  ? 'Pulling...'
                  : driveActionState.pull === 'success'
                  ? 'Pulled from Drive!'
                  : 'Pull from Google Drive'}
              </button>
            </div>
          </section>

          {/* Daily Goals & Schedule Targets */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Daily Goals & Schedule Anchors
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Wake Target</label>
                <input
                  type="time"
                  value={goals.wakeTarget || '06:00'}
                  onChange={(e) => setGoals({ ...goals, wakeTarget: e.target.value })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Focus Start Target</label>
                <input
                  type="time"
                  value={goals.startFocusTarget || '07:30'}
                  onChange={(e) => setGoals({ ...goals, startFocusTarget: e.target.value })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Job Apps / Day</label>
                <input
                  type="number"
                  value={targets.jobApplications ?? 10}
                  onChange={(e) => setGoals({ ...goals, dailyTargets: { ...targets, jobApplications: Number(e.target.value) } })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">SQL Problems / Day</label>
                <input
                  type="number"
                  value={targets.sqlProblems ?? 3}
                  onChange={(e) => setGoals({ ...goals, dailyTargets: { ...targets, sqlProblems: Number(e.target.value) } })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">DSA Problems / Day</label>
                <input
                  type="number"
                  value={targets.dsaProblems ?? 2}
                  onChange={(e) => setGoals({ ...goals, dailyTargets: { ...targets, dsaProblems: Number(e.target.value) } })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Focus Goal (mins)</label>
                <input
                  type="number"
                  value={targets.focusMinutes ?? 240}
                  onChange={(e) => setGoals({ ...goals, dailyTargets: { ...targets, focusMinutes: Number(e.target.value) } })}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>
            </div>
          </section>

          {/* Habits */}
          <section className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Daily Habits Checklist (one per line)
            </label>
            <textarea
              rows={4}
              value={habitsText}
              onChange={(e) => setHabitsText(e.target.value)}
              className="w-full bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200"
            />
          </section>

          {/* Backup & Save */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 bg-[#0b0d14] border border-slate-700 text-xs text-slate-300 px-3 py-1.5 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
              <label className="inline-flex items-center gap-1.5 bg-[#0b0d14] border border-slate-700 text-xs text-slate-300 px-3 py-1.5 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import JSON
                <input type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
              </label>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-xl cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
