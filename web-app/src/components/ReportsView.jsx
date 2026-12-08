import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Copy, Check, TrendingUp, Clock, Smile } from 'lucide-react';
import { CATEGORY_META, MOOD_OPTIONS, exportToMarkdown, formatMinutes } from '../data/defaultSeed.js';

export default function ReportsView({ data }) {
  const [copied, setCopied] = useState(false);

  const summary = useMemo(() => {
    const dates = Object.keys(data.days || {}).sort();
    const recentDates = dates.slice(-7);

    let totalJobs = 0;
    let totalSql = 0;
    let totalDsa = 0;
    let totalFocusSec = 0;
    let totalDistractSec = 0;
    const moodCounts = {};

    const dailyRows = recentDates.map((date) => {
      const day = data.days[date];
      const m = day.metrics || {};
      let fSec = 0;
      let dSec = 0;
      for (const ev of day.activityEvents || []) {
        if (CATEGORY_META[ev.category]?.productive) fSec += Number(ev.durationSec || 0);
        if (ev.category === 'distraction') dSec += Number(ev.durationSec || 0);
      }
      const fMin = Math.round(fSec / 60);
      const dMin = Math.round(dSec / 60);

      for (const ci of day.checkIns || []) {
        if (ci.mood) moodCounts[ci.mood] = (moodCounts[ci.mood] || 0) + 1;
      }

      return {
        date,
        shortDate: date.slice(5),
        jobs: Number(m.jobApplications || 0),
        sql: Number(m.sqlProblems || 0),
        dsa: Number(m.dsaProblems || 0),
        focusMin: fMin,
        distractMin: dMin,
        wakeTime: day.wakeTime || '—',
        firstFocusTime: day.firstFocusTime || '—',
        habitsCount: (data.goals?.defaultHabits || []).filter((h) => (day.habitsCompleted || []).includes(h)).length
      };
    });

    for (const date of dates) {
      const day = data.days[date];
      const m = day.metrics || {};
      totalJobs += Number(m.jobApplications || 0);
      totalSql += Number(m.sqlProblems || 0);
      totalDsa += Number(m.dsaProblems || 0);
      for (const ev of day.activityEvents || []) {
        if (CATEGORY_META[ev.category]?.productive) totalFocusSec += Number(ev.durationSec || 0);
        if (ev.category === 'distraction') totalDistractSec += Number(ev.durationSec || 0);
      }
    }

    const totalFocusMin = Math.round(totalFocusSec / 60);
    const totalDistractMin = Math.round(totalDistractSec / 60);

    const moodList = Object.entries(moodCounts)
      .map(([id, count]) => ({
        ...(MOOD_OPTIONS.find((x) => x.id === id) || { id, label: id, emoji: '•', color: '#94a3b8' }),
        count
      }))
      .sort((a, b) => b.count - a.count);

    return {
      dailyRows,
      totalJobs,
      totalSql,
      totalDsa,
      totalFocusMin,
      totalDistractMin,
      moodList,
      daysTracked: dates.length
    };
  }, [data]);

  const markdownPreview = useMemo(() => exportToMarkdown(data), [data]);

  const handleCopyMd = async () => {
    await navigator.clipboard.writeText(markdownPreview);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadMd = () => {
    const blob = new Blob([markdownPreview], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Daily Activity & Habit Log.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxBarMinutes = Math.max(
    60,
    ...summary.dailyRows.map((r) => Math.max(r.focusMin, r.distractMin))
  );

  return (
    <div className="space-y-6">
      {/* Cumulative Progress KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard label="Total Job Apps" value={summary.totalJobs} sub={`Cumulative (${summary.daysTracked} days)`} color="text-indigo-400" />
        <KpiCard label="Total DSA Solved" value={summary.totalDsa} sub={`Cumulative (${summary.daysTracked} days)`} color="text-purple-400" />
        <KpiCard label="Total SQL Solved" value={summary.totalSql} sub={`Cumulative (${summary.daysTracked} days)`} color="text-cyan-400" />
        <KpiCard label="Total Tracked Focus" value={formatMinutes(summary.totalFocusMin)} sub={`Cumulative (${summary.daysTracked} days)`} color="text-emerald-400" />
        <KpiCard label="Total Distraction" value={formatMinutes(summary.totalDistractMin)} sub={`Cumulative (${summary.daysTracked} days)`} color="text-rose-400" />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Focus vs Distraction Bar Chart */}
        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              Focus vs. Distraction Time by Day
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Focus</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-500" /> Distraction</span>
            </div>
          </div>

          <div className="h-52 flex items-end gap-4 pt-6 px-2">
            {summary.dailyRows.map((row) => (
              <div key={row.date} className="flex-1 flex flex-col items-center gap-2">
                <div className="w-full h-40 flex items-end justify-center gap-2">
                  <div className="h-full flex flex-col items-center justify-end gap-1">
                    <span className="text-[10px] font-mono text-emerald-300 whitespace-nowrap">
                      {formatMinutes(row.focusMin)}
                    </span>
                    <div
                      title={`Focus: ${formatMinutes(row.focusMin)}`}
                      style={{ height: `${Math.max(4, (row.focusMin / maxBarMinutes) * 82)}%` }}
                      className="w-6 sm:w-8 bg-emerald-500/85 hover:bg-emerald-400 rounded-t-md transition-all"
                    />
                  </div>
                  <div className="h-full flex flex-col items-center justify-end gap-1">
                    <span className="text-[10px] font-mono text-rose-300 whitespace-nowrap">
                      {formatMinutes(row.distractMin)}
                    </span>
                    <div
                      title={`Distraction: ${formatMinutes(row.distractMin)}`}
                      style={{ height: `${Math.max(4, (row.distractMin / maxBarMinutes) * 82)}%` }}
                      className="w-6 sm:w-8 bg-rose-500/85 hover:bg-rose-400 rounded-t-md transition-all"
                    />
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-400">{row.shortDate}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Mood Distribution */}
        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Smile className="w-4 h-4 text-amber-400" />
            Emotional Pattern Breakdown
          </h3>
          {summary.moodList.length === 0 ? (
            <p className="text-sm text-slate-500">No emotional check-ins recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {summary.moodList.map((m) => {
                const maxCount = summary.moodList[0]?.count || 1;
                const pct = Math.round((m.count / maxCount) * 100);
                return (
                  <div key={m.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-200">{m.emoji} {m.label}</span>
                      <span className="text-slate-400">{m.count} check-in{m.count > 1 ? 's' : ''}</span>
                    </div>
                    <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: m.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Schedule Adherence & Daily Output Table */}
      <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3 overflow-x-auto">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-400" />
          Goal-vs-Actual Daily Scorecard
        </h3>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-4">Date</th>
              <th className="py-2 pr-4">Wake (Goal {data.goals?.wakeTarget})</th>
              <th className="py-2 pr-4">Focus Start ({data.goals?.startFocusTarget})</th>
              <th className="py-2 pr-4">Job Apps</th>
              <th className="py-2 pr-4">DSA / SQL</th>
              <th className="py-2 pr-4">Focus</th>
              <th className="py-2 pr-4">Distraction</th>
              <th className="py-2">Habits</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-slate-200">
            {[...summary.dailyRows].reverse().map((r) => (
              <tr key={r.date}>
                <td className="py-2.5 pr-4 font-mono text-indigo-300">{r.date}</td>
                <td className="py-2.5 pr-4">{r.wakeTime}</td>
                <td className="py-2.5 pr-4">{r.firstFocusTime}</td>
                <td className="py-2.5 pr-4 font-semibold">{r.jobs}</td>
                <td className="py-2.5 pr-4">{r.dsa} / {r.sql}</td>
                <td className="py-2.5 pr-4 text-emerald-400">{formatMinutes(r.focusMin)}</td>
                <td className="py-2.5 pr-4 text-rose-400">{formatMinutes(r.distractMin)}</td>
                <td className="py-2.5">{r.habitsCount} / {(data.goals?.defaultHabits || []).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Synced Markdown Log Preview */}
      <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              Auto-Generated Markdown Log (Google Drive Format)
            </h3>
            <p className="text-xs text-slate-400">
              Automatically mirrors your exact `Daily Activity & Habit Log.md` structure.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyMd}
              className="inline-flex items-center gap-1.5 bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 px-3 py-1.5 rounded-lg cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button
              onClick={handleDownloadMd}
              className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-xs text-white px-3 py-1.5 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .md
            </button>
          </div>
        </div>
        <pre className="bg-[#0b0d14] border border-slate-800 rounded-xl p-4 text-xs text-slate-300 font-mono overflow-x-auto max-h-72 overflow-y-auto whitespace-pre-wrap">
          {markdownPreview}
        </pre>
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, color }) {
  return (
    <div className="bg-[#131722] border border-slate-800 rounded-2xl p-4">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
