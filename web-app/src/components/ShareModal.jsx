import React, { useState } from 'react';
import {
  X, Share2, Copy, Check, RefreshCw, Download, Eye, ShieldCheck, ExternalLink
} from 'lucide-react';
import {
  buildReadOnlySnapshot,
  getSavedGoogleApiKey,
  getSavedGoogleClientId
} from '../services/storageService.js';

export default function ShareModal({
  data,
  onPublishShare,
  onUpdateProfileName,
  onClose,
  busy
}) {
  const [ownerName, setOwnerName] = useState(data.profile?.name || '');
  const [copied, setCopied] = useState(false);

  const shareFileId = data.syncConfig?.sharedSnapshotFileId || '';
  const googleApiKey = getSavedGoogleApiKey(data.syncConfig?.googleApiKey);
  const clientId = getSavedGoogleClientId(data.syncConfig?.googleClientId);

  const buildShareUrl = () => {
    if (!shareFileId) return '';
    const base =
      window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'
        ? 'https://pranjal-patil-pers.github.io/daily_activity_tracker/'
        : `${window.location.origin}${window.location.pathname}`;

    const params = new URLSearchParams();
    params.set('share', shareFileId);
    if (ownerName.trim()) params.set('owner', ownerName.trim());
    if (googleApiKey) params.set('k', googleApiKey);
    else if (clientId) params.set('cid', clientId);
    return `${base}?${params.toString()}`;
  };

  const shareUrl = buildShareUrl();

  const handleCopy = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSnapshot = () => {
    const snap = buildReadOnlySnapshot({
      ...data,
      profile: { ...(data.profile || {}), name: ownerName.trim() || data.profile?.name || 'Friend' }
    });
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'daypulse-readonly-snapshot.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#131722] border border-slate-700 rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">Share Read-Only Accountability Dashboard</h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3.5 text-xs text-emerald-200 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong>Full Read-Only Mode:</strong> Your friend can inspect your daily goals, check-ins, SQL Coach progress, activity timeline, reports, and to-dos to keep you accountable—but all editing, deleting, and API keys are stripped & locked.
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Your Display Name (shown on friend&apos;s header)</label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => {
                setOwnerName(e.target.value);
                onUpdateProfileName?.(e.target.value);
              }}
              placeholder="e.g., Pranjal"
              className="w-full bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onPublishShare(ownerName.trim())}
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer transition"
            >
              {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
              {busy
                ? 'Publishing Snapshot...'
                : shareFileId
                ? 'Refresh Friend Snapshot in Drive'
                : 'Publish Read-Only Link via Drive'}
            </button>

            <button
              type="button"
              onClick={handleDownloadSnapshot}
              className="inline-flex items-center gap-1.5 bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 px-3.5 py-2.5 rounded-xl cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Snapshot JSON
            </button>
          </div>

          {shareUrl && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">Read-Only Accountability Link</span>
                {data.syncConfig?.lastSharedAt && (
                  <span className="text-[11px] text-slate-500">
                    Updated {new Date(data.syncConfig.lastSharedAt).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono text-emerald-300"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium px-3 py-2 rounded-xl cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-xl bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-slate-300"
                  title="Preview friend's read-only view"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
              {!googleApiKey && (
                <p className="text-[11px] text-amber-300/90">
                  Tip: For <strong>zero-login</strong> viewing by your friend, add a free Google Drive API Key (restricted to Drive API) in <strong>Settings</strong>. Otherwise, your friend can sign in with Google or load the downloaded snapshot JSON.
                </p>
              )}
              <p className="text-[11px] text-slate-400">
                Every time you click <strong>Drive Sync</strong>, your friend&apos;s snapshot refreshes automatically at the same link.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
